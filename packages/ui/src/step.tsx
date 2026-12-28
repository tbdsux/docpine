import type { ReactNode } from "react"

export function Step({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <li>
      {title && <p className="mt-0 mb-2 font-medium">{title}</p>}
      {children}
    </li>
  )
}
