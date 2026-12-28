import { Icon } from "./icons.js"
import type { SiteInfo } from "./site.js"

/** Moves between the projects of one site. Works without JavaScript. */
export function ProjectSwitcher({ site, project }: { site: SiteInfo; project: string }) {
  const current = site.projects.find((item) => item.name === project)

  return (
    <details className="relative" name="docpine-menu">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md border px-2 py-1 text-sm hover:bg-muted">
        <span className="sr-only">Project: </span>
        {current?.title ?? "Projects"}
        <Icon name="chevron" className="size-3.5 rotate-90" />
      </summary>
      <ul className="absolute top-full left-0 mt-1 min-w-40 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
        {site.projects.map((item) => (
          <li key={item.name}>
            <a
              href={site.base + item.url}
              aria-current={item.name === project ? "true" : undefined}
              className="block rounded-md px-2 py-1.5 hover:bg-muted aria-current:font-medium"
            >
              {item.title}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}
