import type { ReactNode } from "react"

export function Card({ title, href, children }: { title: string; href?: string; children?: ReactNode }) {
  const body = (
    <>
      <span className="font-medium">{title}</span>
      {children && <span className="text-muted-foreground *:my-0">{children}</span>}
    </>
  )
  const className = "card flex flex-col gap-1 rounded-xl border bg-card p-4 text-sm"

  return href ? (
    <a href={href} className={`${className} hover:bg-muted`}>
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  )
}
