import type { ReactNode } from "react"

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="steps my-6">{children}</ol>
}
