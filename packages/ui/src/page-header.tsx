import type { Page } from "@docpine/core"
import type { ReactNode } from "react"

import { PostInfo } from "./post-info.js"

/** The title, description and actions above a page's text. */
export function PageHeader({ page, base, actions }: { page: Page; base: string; actions?: ReactNode }) {
  const { badge } = page.frontmatter as { badge?: string }

  return (
    <div className="mb-8 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          {page.title}
          {badge && (
            <span className="ml-3 rounded-full bg-warning/10 px-2 py-0.5 align-middle text-xs font-medium tracking-normal text-warning">
              {badge}
            </span>
          )}
        </h1>
        {actions}
      </div>
      {page.description && <p className="text-muted-foreground">{page.description}</p>}
      {page.kind === "blog" && page.source && <PostInfo page={page} base={base} />}
    </div>
  )
}
