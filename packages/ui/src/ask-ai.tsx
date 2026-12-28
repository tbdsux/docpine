"use client"

import { lazy, Suspense, useState } from "react"

import { Icon } from "./icons.js"

// Loaded when a reader opens it, like search.
const AskDialog = lazy(() => import("./ask-dialog.js"))

export function AskAi({ endpoint, base }: { endpoint: string; base: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="button needs-js">
        <Icon name="sparkles" className="size-3.5" />
        <span className="max-md:sr-only">Ask AI</span>
      </button>
      {open && (
        <Suspense>
          <AskDialog endpoint={endpoint} base={base} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
