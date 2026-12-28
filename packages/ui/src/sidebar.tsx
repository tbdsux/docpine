import type { NavItem } from "@docpine/core"

import { Icon } from "./icons.js"
import { isPath, type NavProps } from "./site.js"

/** The page tree. Folders are `<details>`, so they open without JavaScript. */
export function Sidebar({ items, current, base }: NavProps) {
  return (
    <nav aria-label="Docs" className="text-sm">
      <List items={items} current={current} base={base} />
    </nav>
  )
}

function List({ items, current, base }: NavProps) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item, index) =>
        "divider" in item ? (
          <li key={`divider:${index}`} className="mt-3 px-2 pt-1 text-xs font-medium text-muted-foreground first:mt-0">
            {item.divider || <hr />}
          </li>
        ) : "href" in item ? (
          <li key={`link:${index}`}>
            <a
              href={isPath(item.href) ? base + item.href : item.href}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {item.title}
              {!isPath(item.href) && <Icon name="external" className="size-3" />}
            </a>
          </li>
        ) : "items" in item ? (
          <li key={`folder:${item.title}`} className="not-first:mt-3">
            <details open={!item.collapsed || holds(item, current)} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-2 py-1 font-medium hover:bg-muted">
                {item.title}
                <Icon
                  name="chevron"
                  className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90"
                />
              </summary>
              <div className="mt-0.5 ml-2 border-l pl-2">
                <List items={item.items} current={current} base={base} />
              </div>
            </details>
          </li>
        ) : (
          <li key={item.url}>
            <a
              href={base + item.url}
              aria-current={item.url === current ? "page" : undefined}
              className="flex items-center gap-2 rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
            >
              {item.title}
              {item.badge && <span className="text-xs text-warning">{item.badge}</span>}
            </a>
          </li>
        )
      )}
    </ul>
  )
}

const holds = (item: NavItem, url: string): boolean =>
  "items" in item ? item.items.some((child) => holds(child, url)) : "url" in item && item.url === url
