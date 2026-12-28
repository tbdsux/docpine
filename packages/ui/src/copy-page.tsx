"use client"

import { useState } from "react"

import { useCopy } from "./copy-button.js"
import { Icon } from "./icons.js"

/** Copies the page's Markdown, for pasting into an AI chat or an issue. */
export function CopyPage({ href }: { href: string }) {
  const { copied, copy } = useCopy()
  const [failed, setFailed] = useState(false)
  const run = async () => {
    try {
      const response = await fetch(href)

      if (!response.ok) throw new Error(String(response.status))

      await copy(await response.text())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <button type="button" onClick={run} className="button needs-js text-xs">
      <Icon name={copied ? "check" : "copy"} className="size-3.5" />
      <span aria-live="polite">{copied ? "Copied" : failed ? "Couldn’t copy" : "Copy Markdown"}</span>
    </button>
  )
}
