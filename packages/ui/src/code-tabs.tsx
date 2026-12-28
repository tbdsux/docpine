"use client"

import { useId, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react"

import { TabsContext } from "./tabs-context.js"

// One saved choice per sync key, shared by every tab group on every page. The browser
// sends "storage" events to other tabs only, so `save` sends one here as well. Anything
// else on the page can join a group by reading the same key and sending the same event.
// Storage throws where it's blocked, and then the choice lasts until a full load.
const unsaved = new Map<string, string>()
const storageKey = (sync: string) => `docpine-tab:${sync}`

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener)

  return () => window.removeEventListener("storage", listener)
}

function read(key: string) {
  try {
    return localStorage.getItem(storageKey(key)) ?? unsaved.get(key) ?? null
  } catch {
    return unsaved.get(key) ?? null
  }
}

function save(key: string, value: string) {
  unsaved.set(key, value)

  try {
    localStorage.setItem(storageKey(key), value)
  } catch {
    // Kept in `unsaved` instead.
  }

  window.dispatchEvent(new StorageEvent("storage", { key: storageKey(key), newValue: value }))
}

export type CodeTabsProps = {
  labels: string[]
  /** Groups with the same key switch together and remember the choice. */
  sync?: string
  className?: string
  /** One TabPanel per label. */
  children: ReactNode
}

export function CodeTabs({ labels, sync, className = "", children }: CodeTabsProps) {
  const id = useId()
  const [own, setOwn] = useState(0)
  const saved = useSyncExternalStore(
    subscribe,
    () => (sync ? read(sync) : null),
    () => null
  )
  // Two tabs can have one name. The one that was picked here stays open.
  const synced = saved === null || labels[own] === saved ? own : labels.indexOf(saved)
  const active = synced >= 0 ? synced : own

  const select = (index: number) => {
    setOwn(index)

    if (sync) save(sync, labels[index]!)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = {
      ArrowRight: (active + 1) % labels.length,
      ArrowLeft: (active - 1 + labels.length) % labels.length,
      Home: 0,
      End: labels.length - 1,
    }[event.key]

    if (next === undefined) return

    event.preventDefault()
    select(next)
    event.currentTarget.querySelectorAll("button")[next]?.focus()
  }

  return (
    <div className={`tabs my-6 rounded-xl border ${className}`}>
      {/* The line below is a shadow, so the open tab can cover it and join its panel. */}
      <div
        role="tablist"
        onKeyDown={onKeyDown}
        className="needs-js flex overflow-x-auto rounded-t-[inherit] shadow-[inset_0_-1px_var(--border)]"
      >
        {labels.map((label, index) => (
          <button
            key={index}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={index === active}
            tabIndex={index === active ? 0 : -1}
            onClick={() => select(index)}
            className="cursor-pointer border-r px-4 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground -outline-offset-2 hover:text-foreground aria-selected:bg-muted aria-selected:font-medium aria-selected:text-foreground"
          >
            {label}
          </button>
        ))}
      </div>
      <TabsContext value={{ active, id }}>{children}</TabsContext>
    </div>
  )
}
