import Anthropic from "@anthropic-ai/sdk"

import { remoteDocs } from "./docs-source.js"

export type AskOptions = {
  /** The deployed docs site, such as "https://docs.example.com". */
  site: string
  /** The API client. The default reads `ANTHROPIC_API_KEY`. */
  client?: Anthropic
  /** Defaults to "claude-opus-5-6". */
  model?: Anthropic.Model
  /** Other origins that may ask, such as "http://localhost:3000". The site's own always can. */
  allowedOrigins?: string[]
}

type Turn = { question: string; answer: string }

const instructions = `You answer questions about a software library from its documentation.

The search results in the last message are pages of that documentation. Answer only from them. If they don't hold the answer, say so in one sentence and name the closest topic they do cover. Don't fill gaps from what you know about similar libraries, because a wrong API name costs the reader more than no answer.

Write short, plain paragraphs. Put code in fenced blocks and API names in backticks. Don't use headings, tables, bold text or links; the reader sees links to the pages you cite below your answer.`

const maxQuestion = 1000
const maxBody = 100_000

/**
 * Answers the Ask AI box. Deploy it yourself, with your own API key: the key stays
 * on your server, and the docs site only knows this handler's address.
 */
export function createAskHandler({ site, client, model = "claude-opus-5-6", allowedOrigins = [] }: AskOptions) {
  const docs = remoteDocs(site)
  const origins = new Set([site, ...allowedOrigins].map(originOf))
  let api = client

  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get("origin") ?? ""
    const headers = {
      vary: "origin",
      ...(origins.has(origin) && {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "content-type",
        "access-control-allow-methods": "POST",
      }),
    }
    const fail = (status: number, error: string) => Response.json({ error }, { status, headers })

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers })

    if (request.method !== "POST") return fail(405, "Send a POST request.")

    if (!origins.has(origin)) return fail(403, "This origin can't ask questions here.")

    const input = parse(await readBody(request))

    if (typeof input === "string") return fail(400, input)

    // A follow-up such as "and in Python?" only makes sense with the question before it.
    const query = [input.history.at(-1)?.question, input.question].filter(Boolean).join(" ")
    let pages: { title: string; url: string; text: string }[]

    try {
      const hits = await docs.search(query, { limit: 30 })
      const urls = [...new Map(hits.map((hit) => [hit.id.split("#")[0]!, hit.title]))].slice(0, 5)
      const read = await Promise.all(urls.map(async ([url, title]) => ({ url, title, text: await docs.read(url) })))
      pages = read.filter((page): page is (typeof pages)[number] => !!page.text)
    } catch (error) {
      console.error(error)

      return fail(502, "The docs couldn't be read.")
    }

    api ??= new Anthropic()
    const stream = api.beta.messages.stream(
      {
        model,
        max_tokens: 16_000,
        output_config: { effort: "medium" },
        // If a safety classifier wrongly declines a question, another model answers it.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: instructions,
        messages: [
          ...input.history.flatMap(({ question, answer }) => [
            { role: "user" as const, content: question },
            { role: "assistant" as const, content: answer },
          ]),
          {
            role: "user",
            content: [
              ...pages.map((page) => ({
                type: "search_result" as const,
                source: page.url,
                title: page.title,
                content: [{ type: "text" as const, text: page.text }],
                citations: { enabled: true },
              })),
              {
                type: "text",
                text: pages.length
                  ? input.question
                  : `${input.question}\n\n(The documentation search found no pages for this.)`,
              },
            ],
          },
        ],
      },
      { signal: request.signal }
    )

    const encoder = new TextEncoder()
    const cited = new Map<string, string>()
    let isOpen = true
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (data: object) => controller.enqueue(encoder.encode(`${JSON.stringify(data)}\n`))

        try {
          for await (const event of stream) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta")
              send({ text: event.delta.text })

            if (
              event.type === "content_block_delta" &&
              event.delta.type === "citations_delta" &&
              event.delta.citation.type === "search_result_location"
            ) {
              const { source, title } = event.delta.citation

              if (cited.has(source)) continue

              cited.set(source, title ?? source)
              send({ sources: [...cited].map(([url, title]) => ({ url, title })) })
            }

            if (event.type === "message_delta" && event.delta.stop_reason === "refusal")
              send({ error: "This question can't be answered here." })
          }
        } catch (error) {
          // The reader gets a plain message; the owner gets the reason in their logs. A reader who left needs neither.
          if (isOpen && !request.signal.aborted) {
            console.error(error)
            send({ error: "The answer couldn't be finished." })
          }
        } finally {
          if (isOpen) controller.close()
        }
      },
      cancel() {
        isOpen = false
        stream.abort()
      },
    })

    return new Response(body, {
      headers: { ...headers, "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
    })
  }
}

/** An origin as browsers send it, without a slash at the end. An app's own scheme has none, so it stays as written. */
function originOf(address: string) {
  const origin = URL.parse(address)?.origin ?? "null"

  return origin === "null" ? address : origin
}

/** Reads the request's text, but no more than `parse` needs to see that it's too long. */
async function readBody(request: Request) {
  const reader = request.body?.getReader()
  const decoder = new TextDecoder()
  let text = ""

  while (reader && text.length <= maxBody) {
    const { done, value } = await reader.read()

    if (done) return text + decoder.decode()

    text += decoder.decode(value, { stream: true })
  }

  await reader?.cancel()

  return text
}

/** Reads the request, or says what's wrong with it. Anyone can send one, so nothing is taken on trust. */
function parse(body: string): { question: string; history: Turn[] } | string {
  if (body.length > maxBody) return "The request is too long."

  let data: { question?: unknown; history?: unknown }

  try {
    data = JSON.parse(body) as typeof data
  } catch {
    return "Send JSON."
  }

  const question = typeof data?.question === "string" ? data.question.trim() : ""

  if (!question) return "`question` is required."

  if (question.length > maxQuestion) return `Keep the question under ${maxQuestion} characters.`

  const history = (Array.isArray(data.history) ? (data.history as Partial<Turn>[]) : [])
    .filter(
      (turn): turn is Turn =>
        !!turn &&
        typeof turn.question === "string" &&
        typeof turn.answer === "string" &&
        !!turn.question.trim() &&
        !!turn.answer.trim()
    )
    .slice(-5)

  return { question, history }
}
