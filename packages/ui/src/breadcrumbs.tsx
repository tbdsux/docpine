import type { NavFolder } from "@docpine/core"

import { Icon } from "./icons.js"

/** The folders above a page. They have no page of their own, so they aren't links. */
export function Breadcrumbs({ trail, title }: { trail: NavFolder[]; title: string }) {
  if (!trail.length) return null

  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1.5">
        {trail.map((folder) => (
          <li key={folder.title} className="flex items-center gap-1.5">
            {folder.title}
            <Icon name="chevron" className="size-3.5" />
          </li>
        ))}
        <li aria-current="page" className="text-foreground">
          {title}
        </li>
      </ol>
    </nav>
  )
}
