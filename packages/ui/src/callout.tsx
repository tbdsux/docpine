import type { ReactNode } from "react"

import { Icon } from "./icons.js"

const types = {
  note: { title: "Note", icon: "info", color: "text-info" },
  tip: { title: "Tip", icon: "sparkles", color: "text-success" },
  warning: { title: "Warning", icon: "warning", color: "text-warning" },
  danger: { title: "Danger", icon: "warning", color: "text-destructive" },
} as const

export type CalloutProps = {
  type?: keyof typeof types
  title?: string
  children: ReactNode
}

export function Callout({ type = "note", title, children }: CalloutProps) {
  const { icon, color, title: fallback } = types[type] ?? types.note

  return (
    <aside className="my-6 grid grid-cols-[auto_1fr] gap-x-2.5 rounded-xl border bg-card px-4 py-3 text-sm">
      <Icon name={icon} className={`mt-1.5 size-4 ${color}`} />
      <div className="min-w-0">
        <p className={`my-0 font-medium ${color}`}>{title ?? fallback}</p>
        <div className="mt-1 text-muted-foreground *:first:mt-0 *:last:mb-0">{children}</div>
      </div>
    </aside>
  )
}
