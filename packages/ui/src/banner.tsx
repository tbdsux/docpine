"use client"

import { bannerKey } from "./banner-script.js"
import { Icon } from "./icons.js"
import { isPath, type SiteInfo } from "./site.js"

/** News above the header of every page. A new text shows again to readers who closed the last one. */
export function Banner({ site }: { site: SiteInfo }) {
  if (!site.banner) return null

  const { text, href } = site.banner

  const close = () => {
    document.documentElement.classList.add("banner-closed")

    try {
      localStorage.setItem(bannerKey, text)
    } catch {
      // Storage is blocked, so it stays closed until the next full load.
    }
  }

  return (
    <aside aria-label="Announcement" className="site-banner relative border-b bg-muted px-12 py-2 text-center text-sm">
      {href ? (
        <a href={isPath(href) ? site.base + href : href} className="font-medium underline underline-offset-4">
          {text}
        </a>
      ) : (
        text
      )}
      <button
        type="button"
        onClick={close}
        aria-label="Close announcement"
        className="icon-button needs-js absolute top-0.5 right-2"
      >
        <Icon name="close" />
      </button>
    </aside>
  )
}
