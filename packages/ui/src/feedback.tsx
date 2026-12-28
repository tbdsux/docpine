"use client"

import { useState } from "react"

import { track } from "./site.js"

type State = "idle" | "sending" | "sent" | "failed"

/** Asks whether a page helped, and posts the answer to the site's endpoint. */
export function Feedback({ endpoint, page }: { endpoint: string; page: string }) {
  const [helpful, setHelpful] = useState<boolean>()
  const [state, setState] = useState<State>("idle")

  const send = async (comment: string) => {
    setState("sending")

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ page, helpful, ...(comment && { comment }) }),
      })

      if (!response.ok) throw new Error(String(response.status))

      setState("sent")
      track("feedback", { page, helpful })
    } catch {
      setState("failed")
    }
  }

  if (state === "sent")
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Thanks for the feedback.
      </p>
    )

  return (
    <form
      className="needs-js flex flex-col gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        void send(String(new FormData(event.currentTarget).get("comment") ?? "").trim())
      }}
    >
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="float-left mr-2">Was this page helpful?</legend>
        {[true, false].map((value) => (
          <button
            key={String(value)}
            type="button"
            className="button aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={helpful === value}
            onClick={() => setHelpful(value)}
          >
            {value ? "Yes" : "No"}
          </button>
        ))}
      </fieldset>
      {helpful !== undefined && (
        <>
          <label className="flex flex-col gap-1">
            Anything to add? (optional)
            <textarea name="comment" rows={3} maxLength={2000} className="rounded-md border bg-background p-2" />
          </label>
          <button type="submit" disabled={state === "sending"} className="button self-start">
            {state === "sending" ? "Sending…" : "Send"}
          </button>
        </>
      )}
      {state === "failed" && (
        <p role="alert" className="text-destructive">
          That didn’t send. Try again.
        </p>
      )}
    </form>
  )
}
