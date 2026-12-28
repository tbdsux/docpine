"use client"

import type { Heading } from "@docpine/core"
import { useEffect, useState } from "react"

/** Links to the page's headings, marking the one being read. */
export function OnThisPage({ headings }: { headings: Heading[] }) {
  const [active, setActive] = useState<string>()

  useEffect(() => {
    if (headings.length < 2) return

    let frame = 0
    // A link can't bring a heading near the end of the page to the top. It's the current one all the same,
    // until the reader scrolls on.
    let hash = location.hash

    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setActive(linked(headings, hash) ?? reading(headings)))
    }

    const onHashChange = () => {
      hash = location.hash
      update()
    }

    // Before the page moves, so no other heading lights up on the way.
    const onClick = ({ target }: MouseEvent) => {
      hash = (target instanceof Element && target.closest("a")?.hash) || ""
    }

    const onInput = () => {
      hash = ""
    }

    const inputs = ["wheel", "touchmove", "keydown", "pointerdown"]
    update()
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("hashchange", onHashChange)
    window.addEventListener("click", onClick)
    inputs.forEach((type) => window.addEventListener(type, onInput, { passive: true }))

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", update)
      window.removeEventListener("hashchange", onHashChange)
      window.removeEventListener("click", onClick)
      inputs.forEach((type) => window.removeEventListener(type, onInput))
    }
  }, [headings])

  if (headings.length < 2) return null

  return (
    <nav aria-label="On this page" className="flex flex-col gap-3 text-sm">
      <p className="font-medium">On this page</p>
      {/* Each item draws its own piece of the line, so the pieces join up and the current one can stand out. */}
      <ul>
        {headings.map(({ id, text, level }) => (
          <li
            key={id}
            className={level > 2 ? "border-l" : undefined}
            style={level > 2 ? { paddingLeft: `${(level - 2) * 0.75}rem` } : undefined}
          >
            <a
              href={`#${id}`}
              aria-current={id === active ? "location" : undefined}
              className="block border-l py-1 pl-3 text-muted-foreground hover:text-foreground aria-[current=location]:border-foreground aria-[current=location]:font-medium aria-[current=location]:text-foreground"
            >
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const topOf = (id: string) => document.getElementById(id)?.getBoundingClientRect().top ?? NaN

/** The heading a link led to, while it's on the screen. */
function linked(headings: Heading[], hash: string) {
  // The browser writes some characters of an id differently in an address.
  const id = headings.find((heading) => new URL(`#${heading.id}`, location.href).hash === hash)?.id

  return id !== undefined && topOf(id) >= 0 && topOf(id) < window.innerHeight ? id : undefined
}

/** The last heading above the line being read. */
function reading(headings: Heading[]) {
  const page = document.documentElement
  const height = window.innerHeight
  const end = page.scrollHeight - height
  const first = headings[0] && document.getElementById(headings[0].id)
  // Just below where a link puts its heading.
  const top = (first ? parseFloat(getComputedStyle(first).scrollMarginTop) : 0) + 20
  // Over the last screen the line moves down to the bottom, or it would never get to the last headings.
  const left = end > 0 ? Math.min(1, (end - window.scrollY) / Math.min(end, height)) : 1
  const line = top + (1 - left) * (height - top)

  return (headings.findLast(({ id }) => topOf(id) <= line) ?? headings[0])?.id
}
