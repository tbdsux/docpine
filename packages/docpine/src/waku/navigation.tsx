"use client"

import { useEffect, useRef } from "react"
import { listen, report } from "virtual:docpine/events"
import { useRouter } from "waku/router/client"

/**
 * Turns clicks on plain links into page changes without a full load. Links stay
 * ordinary `<a>` elements everywhere, so they work the same with scripts off.
 */
export function Navigation({ redirects }: { redirects: Record<string, string> }) {
  const { path, push, prefetch } = useRouter()
  const reported = useRef<string>(undefined)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return

      const url = pageUrl(event, redirects)

      if (!url) return

      event.preventDefault()
      void push(url as "/")
    }

    const onPointerOver = (event: PointerEvent) => {
      const url = pageUrl(event, redirects)

      if (url && url.split("#")[0] !== location.pathname + location.search) prefetch(url as "/")
    }

    document.addEventListener("click", onClick)
    document.addEventListener("pointerover", onPointerOver, { passive: true })

    return () => {
      document.removeEventListener("click", onClick)
      document.removeEventListener("pointerover", onPointerOver)
    }
  }, [push, prefetch, redirects])

  useEffect(() => listen?.(), [])

  useEffect(() => {
    document.querySelector<HTMLElement>("[popover]:popover-open")?.hidePopover()

    for (const menu of document.querySelectorAll<HTMLDetailsElement>("details[name=docpine-menu]")) menu.open = false

    // React runs an effect twice in dev.
    if (reported.current !== path) report?.(path)

    reported.current = path
  }, [path])

  return null
}

/** The address to open when an event is on a link to another page of this site. */
function pageUrl(event: Event, redirects: Record<string, string>) {
  const link = event.target instanceof Element ? event.target.closest("a") : null

  if (!link?.href || (link.target && link.target !== "_self") || link.hasAttribute("download")) return undefined

  const url = new URL(link.href)
  const base = import.meta.env.BASE_URL

  if (url.origin !== location.origin || !`${url.pathname}/`.startsWith(base)) return undefined

  // The browser handles a link within the page, and a file such as /guide.md.
  if (url.hash && url.pathname === location.pathname && url.search === location.search) return undefined

  if (/\.(?!\d)\w+$/.test(url.pathname)) return undefined

  // Waku adds the base path itself.
  const path = `/${url.pathname.slice(base.length)}`
  let target: string | undefined

  try {
    // The page a redirect leaves behind is for full loads. The router needs the page it leads to.
    target = redirects[decodeURI(path).replace(/(.)\/$/, "$1")]
  } catch {
    // Its escapes are wrong, so it's no page of this site.
    return undefined
  }

  if (target) return target.startsWith("/") ? target : undefined

  return path + url.search + url.hash
}
