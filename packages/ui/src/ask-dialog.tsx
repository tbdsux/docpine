"use client"

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"

import { Icon } from "./icons.js"
import { track } from "./site.js"

type Source = { title: string; url: string }
type Message = { question: string; answer: string; sources: Source[]; error?: string }

/** Sends questions to the site owner's endpoint, which holds the API key. */
export default function AskDialog({
  endpoint,
  base,
  onClose,
}: {
  endpoint: string
  base: string
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
    // showModal focuses the first button, which is Close, so autoFocus on the input does nothing.
    input.current?.focus()

    return () => request.current?.abort()
  }, [])

  const update = (change: (message: Message) => Message) =>
    setMessages((old) => old.map((message, index) => (index === old.length - 1 ? change(message) : message)))

  const ask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const question = String(new FormData(form).get("question") ?? "").trim()

    if (!question || busy) return

    form.reset()
    setBusy(true)
    track("ask", { question })
    const history = messages
      .filter((message) => message.answer && !message.error)
      .map(({ question, answer }) => ({ question, answer }))
    setMessages((old) => [...old, { question, answer: "", sources: [] }])
    request.current = new AbortController()

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, history }),
        signal: request.current.signal,
      })

      if (!response.ok || !response.body) throw new Error(String(response.status))

      // One JSON event per line: the sources, then the answer in pieces.
      for await (const line of lines(response.body)) {
        const data = JSON.parse(line) as { sources?: Source[]; text?: string; error?: string }

        if (data.error) return update((message) => ({ ...message, error: data.error }))

        update((message) => ({
          ...message,
          sources: data.sources ?? message.sources,
          answer: message.answer + (data.text ?? ""),
        }))
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        update((message) => ({ ...message, error: "The answer didn’t arrive. Try again." }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Ask AI"
      onClose={onClose}
      className="mx-auto mt-[8svh] flex max-h-[80svh] w-full max-w-xl flex-col rounded-xl border bg-popover p-0 text-sm text-popover-foreground shadow-xl backdrop:bg-black/30"
    >
      <div className="flex items-center justify-between border-b px-4 py-2">
        <h2 className="font-medium">Ask AI</h2>
        <button type="button" aria-label="Close" className="icon-button" onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4" aria-live="polite" aria-busy={busy}>
        {!messages.length && (
          <p className="text-muted-foreground">
            Answers come from these docs. Check the linked pages before you rely on one.
          </p>
        )}
        {messages.map((message, index) => (
          <div key={index} className="flex flex-col gap-2">
            <p className="font-medium">{message.question}</p>
            {message.error ? (
              <p role="alert" className="text-destructive">
                {message.error}
              </p>
            ) : (
              <div className="whitespace-pre-wrap">
                {message.answer ? answerText(message.answer) : "Reading the docs…"}
              </div>
            )}
            {message.sources.length > 0 && (
              <ul aria-label="Sources" className="flex flex-wrap gap-2">
                {message.sources.map((source) => (
                  <li key={source.url}>
                    <a
                      href={base + source.url}
                      onClick={() => dialog.current?.close()}
                      className="rounded-md bg-muted px-2 py-1 text-xs hover:underline"
                    >
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={ask} className="flex gap-2 border-t p-3">
        <input
          ref={input}
          name="question"
          autoComplete="off"
          maxLength={1000}
          aria-label="Your question"
          placeholder="How do I…"
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3"
        />
        <button type="submit" disabled={busy} className="button">
          Ask
        </button>
      </form>
    </dialog>
  )
}

/** Shows code as code. Anything else in an answer stays text, so it can't add markup to the page. */
function answerText(text: string): ReactNode[] {
  // The end of the text closes a block that is still arriving.
  return text.split(/(```[^\n]*\n[\s\S]*?(?:```|$)|`[^`\n]+`)/).map((part, index) => {
    if (index % 2 === 0) return part

    if (!part.startsWith("```")) return <code key={index}>{part.slice(1, -1)}</code>

    return (
      <pre key={index} tabIndex={0} className="my-2 overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
        {part.replace(/^```[^\n]*\n/, "").replace(/\n?`{1,3}$/, "")}
      </pre>
    )
  })
}

/** The lines of a stream, as they arrive. The last one may end without a line break. */
async function* lines(body: ReadableStream<Uint8Array>) {
  // Safari can't loop over a stream yet.
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader()
  let rest = ""

  try {
    for (;;) {
      const { done, value = "" } = await reader.read()
      const all = (rest + value).split("\n")
      rest = done ? "" : all.pop()!
      yield* all.filter(Boolean)

      if (done) return
    }
  } finally {
    // Whoever stops reading early, such as after an error, has no use for the rest.
    reader.cancel().catch(() => {})
  }
}
