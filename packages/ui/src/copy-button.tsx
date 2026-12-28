"use client"

import { useEffect, useRef, useState } from "react"

import { Icon } from "./icons.js"
import { track } from "./site.js"

/** Copies the code block it sits in, as shown. */
export function CopyButton() {
  const button = useRef<HTMLButtonElement>(null)
  const { copied, copy } = useCopy()
  const [failed, setFailed] = useState(false)

  return (
    <button
      ref={button}
      type="button"
      aria-label={copied ? "Copied" : failed ? "Couldn’t copy" : "Copy code"}
      className="icon-button needs-js size-7 text-muted-foreground"
      onClick={() => {
        const code = button.current?.closest("figure")?.querySelector("pre code")

        if (!code) return

        // A browser can refuse, and has no clipboard at all on a page without HTTPS.
        copy(readCode(code)).then(
          () => {
            setFailed(false)
            track("copy")
          },
          () => setFailed(true)
        )
      }}
    >
      <Icon name={copied ? "check" : failed ? "close" : "copy"} className="size-3.5" />
    </button>
  )
}

/** The code without the type popups and the lines a diff removes. */
function readCode(code: Element) {
  const clone = code.cloneNode(true) as Element
  clone.querySelectorAll(".twoslash-popup-container").forEach((popup) => popup.remove())
  // A type shown below a line takes the place of that line's end.
  clone.querySelectorAll(".twoslash-meta-line").forEach((line) => {
    if (line.nextElementSibling?.matches(".twoslash-meta-line")) line.remove()
    else line.replaceWith("\n")
  })
  clone.querySelectorAll(".line.diff.remove").forEach((line) => {
    if (line.nextSibling?.nodeType === Node.TEXT_NODE) line.nextSibling.remove()

    line.remove()
  })

  return clone.textContent ?? ""
}

export function useCopy() {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return

    const timer = setTimeout(() => setCopied(false), 1500)

    return () => clearTimeout(timer)
  }, [copied])
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
  }

  return { copied, copy }
}
