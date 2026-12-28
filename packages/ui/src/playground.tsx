"use client"

import { lazy, Suspense, useState, type ReactNode } from "react"

// CodeMirror and the compiler load when a reader opens the playground, not before.
const PlaygroundEditor = lazy(() => import("./playground-editor.js"))

export type PlaygroundProps = {
  /** What the editor starts with. */
  code: string
  /** The modules the code can import, by the name it uses. */
  modules: Record<string, () => Promise<unknown>>
  /** The same code, highlighted, shown until the editor opens. */
  children: ReactNode
}

export function Playground({ code, modules, children }: PlaygroundProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="playground my-6">
      {open ? (
        <Suspense fallback={children}>
          <PlaygroundEditor code={code} modules={modules} />
        </Suspense>
      ) : (
        children
      )}
      <button type="button" className="button needs-js mt-2" onClick={() => setOpen(!open)}>
        {open ? "Close the editor" : "Edit this code"}
      </button>
    </div>
  )
}
