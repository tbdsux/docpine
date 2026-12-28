import { mkdtemp, writeFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"

import type Anthropic from "@anthropic-ai/sdk"
import type { SearchDoc } from "@docpine/core"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { serveFolder } from "../dist/commands/preview.js"
import { createAskHandler } from "../dist/server/ask.js"
import { pageUrl, remoteDocs } from "../dist/server/docs-source.js"
import { createMcpHandler } from "../dist/server/mcp.js"

const docs: SearchDoc[] = [
  { id: "/", title: "Home", heading: "", text: "Welcome", project: "default", kind: "doc" },
  { id: "/guides/install", title: "Install", heading: "", text: "Add the package", project: "default", kind: "doc" },
  {
    id: "/guides/install#retry",
    title: "Install",
    heading: "Retry",
    text: "Set retries to try again",
    project: "default",
    kind: "doc",
  },
]
const files: Record<string, string> = {
  "/docs/search.json": JSON.stringify(docs),
  "/docs/index.md": "# Home\n",
  "/docs/guides/install.md": "# Install\n\nSet `retries`.\n",
  "/docs/secret.md": "not a page",
}
let server: Server
let site: string
const asked: string[] = []
beforeAll(async () => {
  server = createServer((request, response) => {
    asked.push(request.url!)
    const file = files[request.url!]
    response.writeHead(file ? 200 : 404).end(file)
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  site = `http://localhost:${(server.address() as AddressInfo).port}/docs`
})
afterAll(() => void server.close())

it("understands the addresses people paste", () => {
  for (const input of [
    "/guides/install",
    "guides/install",
    "/guides/install.md",
    "/guides/install/#x",
    "https://a.dev/docs/guides/install?y",
  ])
    expect(pageUrl(input, "/docs"), input).toBe("/guides/install")

  for (const input of ["/", "", "/index.md", "https://a.dev/docs", "https://a.dev/docs/"])
    expect(pageUrl(input, "/docs"), input).toBe("/")
})

it("doesn't wait forever for a site that never answers", async () => {
  const fetch = vi.fn((url: string) => Promise.resolve(new Response(files[`/docs${url.split("/docs")[1]}`])))
  vi.stubGlobal("fetch", fetch)
  await remoteDocs("https://a.dev/docs").read("/guides/install")
  vi.unstubAllGlobals()
  expect(fetch).toHaveBeenCalledTimes(2)

  for (const [, init] of fetch.mock.calls as unknown as [string, RequestInit?][])
    expect(init?.signal).toBeInstanceOf(AbortSignal)
})

describe("a built site's preview", () => {
  const open = async (written: Record<string, string>) => {
    const folder = await mkdtemp(path.join(tmpdir(), "docpine-serve-"))

    for (const [name, text] of Object.entries(written)) await writeFile(path.join(folder, name), text)

    const preview = serveFolder(folder)
    await new Promise<void>((resolve) => preview.listen(0, resolve))
    const address = `http://localhost:${(preview.address() as AddressInfo).port}`

    return {
      get: async (at: string) => {
        const response = await fetch(address + at)

        return [response.status, response.headers.get("content-type")]
      },
      close: () => preview.close(),
    }
  }

  it("knows the types of the files a site can have", async () => {
    const types = {
      "a.jpeg": "image/jpeg",
      "a.avif": "image/avif",
      "a.woff": "font/woff",
      "a.ttf": "font/ttf",
      "a.otf": "font/otf",
      "a.webm": "video/webm",
      "a.mjs": "text/javascript; charset=utf-8",
      "a.pdf": "application/pdf",
    }
    const { get, close } = await open(Object.fromEntries(Object.keys(types).map((name) => [name, "x"])))

    for (const [name, type] of Object.entries(types)) expect(await get(`/${name}`), name).toEqual([200, type])

    close()
  })
  it("answers 404 for what isn't part of the site, with or without a page for it", async () => {
    const bare = await open({ ".docpine": "" })
    expect((await bare.get("/gone"))[0]).toBe(404)
    expect((await bare.get("/.docpine"))[0]).toBe(404)
    expect((await bare.get("/%zz"))[0]).toBe(400)
    bare.close()
    const site = await open({ ".docpine": "", "404.html": "Not here" })
    expect(await site.get("/gone")).toEqual([404, "text/html; charset=utf-8"])
    site.close()
  })
})

describe("the MCP handler", () => {
  it("lets an agent find and read a page over HTTP", async () => {
    const handler = createMcpHandler({ site })
    const client = new Client({ name: "test", version: "1" })
    await client.connect(
      new StreamableHTTPClientTransport(new URL("https://mcp.example.com/"), {
        fetch: (url, init) => handler(new Request(url, init)),
      }) as Parameters<typeof client.connect>[0]
    )
    const call = async (name: string, args: object) => {
      const { content, isError } = (await client.callTool({ name, arguments: { ...args } })) as {
        content: { text: string }[]
        isError?: boolean
      }

      return { text: content[0]!.text, isError: !!isError }
    }

    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual([
      "search_docs",
      "read_page",
      "list_pages",
    ])
    expect((await call("search_docs", { query: "retries" })).text).toMatch(
      /^Install > Retry\n\/guides\/install#retry\n/
    )
    expect((await call("read_page", { url: "/guides/install#retry" })).text).toContain("Set `retries`.")
    expect((await call("list_pages", {})).text).toBe("- [Home](/)\n- [Install](/guides/install)")
    expect(await call("read_page", { url: "/secret" })).toMatchObject({ isError: true })
    expect(asked).not.toContain("/docs/secret.md")
    await client.close()
  })
})

describe("the Ask AI handler", () => {
  type Params = {
    messages: { role: string; content: string | { type: string; source?: string; text?: string }[] }[]
    model: string
  }
  const fake = (events: object[]) => {
    const calls: Params[] = []
    const client = {
      beta: {
        messages: {
          stream: (params: Params) => {
            calls.push(params)

            return {
              abort() {},
              async *[Symbol.asyncIterator]() {
                yield* events
              },
            }
          },
        },
      },
    } as unknown as Anthropic

    return { client, calls }
  }

  const text = (value: string) => ({ type: "content_block_delta", delta: { type: "text_delta", text: value } })
  const cite = (source: string, title: string) => ({
    type: "content_block_delta",
    delta: { type: "citations_delta", citation: { type: "search_result_location", source, title } },
  })
  const ask = (
    handler: (request: Request) => Promise<Response>,
    body: unknown,
    headers: Record<string, string> = { origin: new URL(site).origin }
  ) =>
    handler(
      new Request("https://ask.example.com", {
        method: "POST",
        headers,
        body: typeof body === "string" ? body : JSON.stringify(body),
      })
    )
  const lines = async (response: Response) =>
    (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as object)

  it("answers from the matching pages and names the ones it used", async () => {
    const { client, calls } = fake([
      text("Set `retries`"),
      cite("/guides/install", "Install"),
      cite("/guides/install", "Install"),
      text("."),
    ])
    const response = await ask(createAskHandler({ site, client }), { question: "How do I set retries?" })
    expect(response.headers.get("access-control-allow-origin")).toBe(new URL(site).origin)
    expect(await lines(response)).toEqual([
      { text: "Set `retries`" },
      { sources: [{ url: "/guides/install", title: "Install" }] },
      { text: "." },
    ])
    const content = calls[0]!.messages.at(-1)!.content as { type: string; source?: string; text?: string }[]
    expect(content[0]).toMatchObject({
      type: "search_result",
      source: "/guides/install",
      citations: { enabled: true },
      content: [{ text: files["/docs/guides/install.md"] }],
    })
    expect(content.at(-1)).toEqual({ type: "text", text: "How do I set retries?" })
    expect(calls[0]!.model).toBe("claude-opus-5-6")
  })
  it("sends earlier turns, and searches with the last question", async () => {
    const { client, calls } = fake([])
    await (
      await ask(createAskHandler({ site, client }), {
        question: "And then?",
        history: [{ question: "retries?", answer: "Set them." }, { question: 1 }],
      })
    ).text()
    expect(calls[0]!.messages.slice(0, 2)).toEqual([
      { role: "user", content: "retries?" },
      { role: "assistant", content: "Set them." },
    ])
    expect(calls[0]!.messages).toHaveLength(3)
    expect((calls[0]!.messages[2]!.content as object[]).length).toBeGreaterThan(1)
  })
  it("turns away other sites and bad requests without calling the API", async () => {
    const { client, calls } = fake([])
    const handler = createAskHandler({ site, client, allowedOrigins: ["http://localhost:3000"] })
    const status = async (body: unknown, headers?: Record<string, string>) => (await ask(handler, body, headers)).status
    expect(await status({ question: "a" }, { origin: "https://evil.example" })).toBe(403)
    expect(await status({ question: "a" }, {})).toBe(403)
    expect(await status("{")).toBe(400)
    expect(await status("null")).toBe(400)
    expect(await status({ question: " " })).toBe(400)
    expect(await status({ question: "a".repeat(1001) })).toBe(400)
    expect(await status({ question: "a", history: "x".repeat(100_001) })).toBe(400)
    expect((await handler(new Request("https://ask.example.com"))).status).toBe(405)
    const preflight = await handler(
      new Request("https://ask.example.com", { method: "OPTIONS", headers: { origin: "http://localhost:3000" } })
    )
    expect([preflight.status, preflight.headers.get("access-control-allow-origin")]).toEqual([
      204,
      "http://localhost:3000",
    ])
    expect(calls).toEqual([])
  })
  it("stops reading a request that is too long", async () => {
    const { client, calls } = fake([])
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        // Far more than fits in memory, if anyone would read it all.
        if (sent++ > 1000) return controller.close()

        controller.enqueue(new Uint8Array(50_000).fill(97))
      },
    })
    const init = { method: "POST", headers: { origin: new URL(site).origin }, body, duplex: "half" }
    const response = await createAskHandler({ site, client })(new Request("https://ask.example.com", init))
    expect([response.status, await response.json()]).toEqual([400, { error: "The request is too long." }])
    expect(sent).toBeLessThan(10)
    expect(calls).toEqual([])
  })
  it("knows an allowed origin by its address, however it's written", async () => {
    const allowedOrigins = ["http://localhost:3000/", "https://App.example.com:443/docs", "capacitor://localhost"]
    const handler = createAskHandler({ site, client: fake([]).client, allowedOrigins })
    const status = async (origin: string) => (await ask(handler, { question: "a" }, { origin })).status

    for (const origin of ["http://localhost:3000", "https://app.example.com", "capacitor://localhost"])
      expect(await status(origin), origin).toBe(200)

    // What a browser sends for a page without an origin. Every address it can't name has this one.
    expect(await status("null")).toBe(403)
  })
  it("ends quietly when the reader closes the answer", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    let stop = () => {}

    const stopped = new Promise<void>((resolve) => (stop = resolve))
    const client = {
      beta: {
        messages: {
          stream: () => ({
            abort: () => stop(),
            async *[Symbol.asyncIterator]() {
              yield text("Set")
              await stopped

              throw new Error("Request was aborted.")
            },
          }),
        },
      },
    } as unknown as Anthropic
    const reader = (await ask(createAskHandler({ site, client }), { question: "a" })).body!.getReader()
    await reader.read()
    await reader.cancel()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })
  it("tells the reader when an answer is refused or breaks, without the reason", async () => {
    const refused = fake([text("Hm"), { type: "message_delta", delta: { stop_reason: "refusal" } }])
    expect(
      (await lines(await ask(createAskHandler({ site, client: refused.client }), { question: "a" }))).at(-1)
    ).toEqual({ error: "This question can't be answered here." })
    const broken = {
      beta: {
        messages: {
          stream: () => ({
            abort() {},
            async *[Symbol.asyncIterator]() {
              throw new Error("401 sk-ant-secret")
            },
          }),
        },
      },
    } as unknown as Anthropic
    const error = console.error
    console.error = () => {}

    const body = await (await ask(createAskHandler({ site, client: broken }), { question: "a" })).text()
    console.error = error
    expect(body).toBe('{"error":"The answer couldn\'t be finished."}\n')
  })
})
