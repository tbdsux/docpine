"use client"

import type { SearchDoc } from "@docpine/core"
import { createSearch } from "@docpine/core/search"
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"

import type { SearchProps } from "./search.js"
import { track } from "./site.js"

type SearchFn = ReturnType<typeof createSearch>

// Shared by every open. A failed request is forgotten, so the next open tries again.
let request: Promise<SearchFn> | undefined
const load = (base: string) =>
  (request ??= fetch(`${base}/search.json`)
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status))

      return response.json() as Promise<SearchDoc[]>
    })
    .then(createSearch)
    .catch((error: unknown) => {
      request = undefined

      throw error
    }))

export default function SearchDialog({ base, projects, project, onClose }: SearchProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState("")
  const [scope, setScope] = useState("")
  const [active, setActive] = useState(0)
  const [search, setSearch] = useState<{ run: SearchFn } | "failed">()
  const deferred = useDeferredValue(query.trim())

  useEffect(() => {
    dialog.current?.showModal()
    load(base).then(
      (run) => setSearch({ run }),
      () => setSearch("failed")
    )
  }, [base])

  const hits = useMemo(
    () =>
      deferred && search && search !== "failed" ? search.run(deferred, { project: scope || undefined, limit: 30 }) : [],
    [deferred, scope, search]
  )
  const selected = Math.min(active, hits.length - 1)

  const onKeyDown = (event: KeyboardEvent) => {
    // These keys pick a word while someone writes Japanese, for one. Safari says so with a key code only.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return

    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]

    if (step && hits.length) {
      event.preventDefault()
      const next = (selected + step + hits.length) % hits.length
      setActive(next)
      list.current?.children[next]?.scrollIntoView({ block: "nearest" })
    }

    if (event.key === "Enter") {
      event.preventDefault()
      list.current?.querySelectorAll("a")[selected]?.click()
    }
  }

  const status =
    search === "failed"
      ? "Search didn’t load. Close it and open it again."
      : !search
        ? "Loading…"
        : deferred && !hits.length
          ? `Nothing found for “${deferred}”.`
          : ""

  return (
    <dialog
      ref={dialog}
      aria-label="Search docs"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
      className="mx-auto mt-[10svh] w-full max-w-xl rounded-xl border bg-popover p-0 text-popover-foreground shadow-xl backdrop:bg-black/30"
    >
      <div className="flex items-center gap-2 border-b px-3">
        <input
          // In a "search" field, the first Escape would only clear the text.
          type="text"
          enterKeyHint="go"
          autoComplete="off"
          role="combobox"
          autoFocus
          aria-label="Search docs"
          aria-expanded={hits.length > 0}
          aria-controls="docs-search-results"
          aria-activedescendant={hits.length ? `docs-search-${selected}` : undefined}
          placeholder="Search docs"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        {projects.length > 1 && (
          <select
            aria-label="Search in"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            className="h-8 rounded-md border bg-background px-2 text-xs"
          >
            <option value="">All projects</option>
            {[...projects]
              .sort((a, b) => Number(b.name === project) - Number(a.name === project))
              .map((item) => (
                <option key={item.name} value={item.name}>
                  {item.title}
                </option>
              ))}
          </select>
        )}
      </div>
      <p role="status" className={status ? "p-4 text-sm text-muted-foreground" : "sr-only"}>
        {status || (deferred && `${hits.length} results`)}
      </p>
      <div
        ref={list}
        id="docs-search-results"
        role="listbox"
        aria-label="Results"
        className="max-h-[60svh] overflow-y-auto p-1 empty:hidden"
      >
        {hits.map((hit, index) => (
          <a
            key={hit.id}
            id={`docs-search-${index}`}
            role="option"
            aria-selected={index === selected}
            href={base + hit.id}
            tabIndex={-1}
            onPointerMove={() => setActive(index)}
            onClick={() => {
              track("search", { query: deferred, result: hit.id })
              dialog.current?.close()
            }}
            className="block rounded-lg px-3 py-2 text-sm aria-selected:bg-muted"
          >
            <span className="font-medium">{hit.title}</span>
            {hit.heading && <span className="text-muted-foreground"> › {hit.heading}</span>}
            {hit.excerpt && (
              <span className="block truncate text-xs text-muted-foreground">
                <Marked text={hit.excerpt} query={deferred} />
              </span>
            )}
          </a>
        ))}
      </div>
    </dialog>
  )
}

/** Marks the words that were searched for. */
function Marked({ text, query }: { text: string; query: string }) {
  const words = query
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .sort((a, b) => b.length - a.length)

  return text.split(new RegExp(`(${words.join("|")})`, "i")).map((part, index) =>
    index % 2 ? (
      <mark key={index} className="bg-transparent font-medium text-foreground">
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    )
  )
}
