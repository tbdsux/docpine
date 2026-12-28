import type { NavPage } from "@docpine/core"
import type { ReactNode } from "react"

import { Icon } from "./icons.js"
import { formatDate } from "./post-info.js"

export type PageFooterProps = {
  base: string
  previous?: NavPage
  next?: NavPage
  /** Where to edit the page's file. */
  editUrl?: string
  updatedAt?: string
  feedback?: ReactNode
}

export function PageFooter({ base, previous, next, editUrl, updatedAt, feedback }: PageFooterProps) {
  const link = "flex flex-1 flex-col gap-1 rounded-xl border p-4 text-sm hover:bg-muted"

  return (
    <footer className="mt-12 flex flex-col gap-6 border-t pt-6">
      {feedback}
      {(editUrl || updatedAt) && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          {editUrl && (
            <a href={editUrl} className="underline underline-offset-4 hover:text-foreground">
              Edit this page
            </a>
          )}
          {updatedAt && (
            <p>
              Last updated <time dateTime={updatedAt}>{formatDate(updatedAt)}</time>
            </p>
          )}
        </div>
      )}
      {(previous || next) && (
        <nav aria-label="Previous and next page" className="flex flex-wrap gap-3">
          {previous && (
            <a href={base + previous.url} rel="prev" className={link}>
              <span className="flex items-center gap-1 text-muted-foreground">
                <Icon name="left" className="size-3.5" /> Previous
              </span>
              <span className="font-medium">{previous.title}</span>
            </a>
          )}
          {next && (
            <a href={base + next.url} rel="next" className={`${link} items-end text-right`}>
              <span className="flex items-center gap-1 text-muted-foreground">
                Next <Icon name="right" className="size-3.5" />
              </span>
              <span className="font-medium">{next.title}</span>
            </a>
          )}
        </nav>
      )}
    </footer>
  )
}
