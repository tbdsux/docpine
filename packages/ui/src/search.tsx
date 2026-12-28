"use client"

import { lazy, Suspense, useEffect, useState } from "react"

import { Icon } from "./icons.js"
import type { SiteInfo } from "./site.js"

// The search code and the index both wait until someone opens search.
const SearchDialog = lazy(() => import("./search-dialog.js"))

export type SearchProps = {
  base: string
  projects: SiteInfo["projects"]
  /** The project of the current page. */
  project: string
}

export function Search(props: SearchProps) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.defaultPrevented) return

      event.preventDefault()
      setOpen((value) => !value)
    }

    document.addEventListener("keydown", onKeyDown)

    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="needs-js flex h-8 items-center gap-2 rounded-lg border px-2.5 text-sm text-muted-foreground hover:bg-muted md:w-56"
      >
        <Icon name="search" className="size-3.5" />
        <span className="max-md:sr-only">Search docs</span>
        <kbd aria-hidden="true" className="ml-auto max-md:hidden">
          ⌘K
        </kbd>
      </button>
      {open && (
        <Suspense>
          <SearchDialog {...props} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
