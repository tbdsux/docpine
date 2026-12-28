"use client"

import { use, type ReactNode } from "react"

import { TabsContext } from "./tabs-context.js"

/** Without JavaScript every panel shows, each under its label. */
export function TabPanel({ index, label, children }: { index: number; label: string; children: ReactNode }) {
  const { active, id } = use(TabsContext)

  return (
    <div
      role="tabpanel"
      id={`${id}-panel-${index}`}
      aria-labelledby={`${id}-tab-${index}`}
      data-active={index === active}
    >
      <p className={`hide-with-js m-0 px-4 py-1 font-mono text-xs font-medium ${index ? "border-y" : "border-b"}`}>
        {label}
      </p>
      <div className="tab-body">{children}</div>
    </div>
  )
}
