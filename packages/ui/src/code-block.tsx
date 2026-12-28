import type { ReactNode } from "react"

import { CopyButton } from "./copy-button.js"

export type CodeBlockProps = {
  lang: string
  /** A file name, shown above the code. */
  title?: string
  /** Highlighted at build time. Shiki escapes the code. */
  html?: string
  /** Used instead of `html` when part of the code changes in the browser. */
  children?: ReactNode
}

export function CodeBlock({ lang, title, html, children }: CodeBlockProps) {
  return (
    <figure data-lang={lang} className="code-block group/code relative my-4 rounded-xl bg-muted text-sm">
      {title && (
        <figcaption className="border-b px-4 py-3 pr-12 font-mono text-xs text-muted-foreground">{title}</figcaption>
      )}
      <div className={`absolute right-1.5 z-10 ${title ? "top-1.5" : "top-3.5 rounded-lg bg-muted"}`}>
        <CopyButton />
      </div>
      {html === undefined ? <div>{children}</div> : <div dangerouslySetInnerHTML={{ __html: html }} />}
    </figure>
  )
}
