"use client"

import { Icon } from "./icons.js"

/** Switches between light and dark. Picking the system's own setting follows it again. */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement
    const system = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    const current = root.classList.contains("dark") ? "dark" : root.classList.contains("light") ? "light" : system
    const next = current === "dark" ? "light" : "dark"
    root.classList.remove("dark", "light")

    if (next !== system) root.classList.add(next)

    try {
      if (next === system) localStorage.removeItem("docpine-theme")
      else localStorage.setItem("docpine-theme", next)
    } catch {
      // Storage is blocked, so the choice lasts until the next full load.
    }

    // The browser tells only other tabs. This lets next-themes and the like follow along here.
    window.dispatchEvent(new StorageEvent("storage", { key: "docpine-theme", newValue: next === system ? null : next }))
  }

  return (
    <button type="button" onClick={toggle} aria-label="Switch between light and dark" className="icon-button needs-js">
      <Icon name="sun" className="size-4 dark:hidden" />
      <Icon name="moon" className="hidden size-4 dark:block" />
    </button>
  )
}
