"use client"

import { useState } from "react"

// Not lazy: React shows a lazy component 300 ms late, however fast it loads.
import AskDialog from "./ask-dialog.js"
import { Icon } from "./icons.js"

export function AskAi({ endpoint, base }: { endpoint: string; base: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="button needs-js">
        <Icon name="sparkles" className="size-3.5" />
        <span className="max-md:sr-only">Ask AI</span>
      </button>
      {open && <AskDialog endpoint={endpoint} base={base} onClose={() => setOpen(false)} />}
    </>
  )
}
