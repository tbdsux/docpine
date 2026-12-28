import type { ReactNode } from "react"

/** Shows a nested Markdown list as files and folders. */
export function FileTree({ children }: { children: ReactNode }) {
  return <div className="file-tree my-6 rounded-xl border bg-card p-4 font-mono text-sm">{children}</div>
}
