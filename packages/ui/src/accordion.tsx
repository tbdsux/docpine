import type { ReactNode } from "react"

import { Icon } from "./icons.js"

export type AccordionProps = {
  title: string
  /** Starts open. */
  open?: boolean
  /** Accordions with the same group close each other. */
  group?: string
  children: ReactNode
}

export function Accordion({ title, open, group, children }: AccordionProps) {
  return (
    <details open={open} name={group} className="group my-3 rounded-xl border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-medium hover:bg-muted">
        {title}
        <Icon name="chevron" className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
      </summary>
      <div className="border-t px-4 py-3 text-sm *:first:mt-0 *:last:mb-0">{children}</div>
    </details>
  )
}
