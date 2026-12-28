import type { NavItem } from "@docpine/core"

/** What the layout knows about the whole site. */
export type SiteInfo = {
  title: string
  description?: string
  /** The site's address without its path, or empty when it isn't set. */
  origin: string
  /** The path the site is served under, such as "/docs", or empty. */
  base: string
  /** The favicon's name in the public folder. */
  icon?: string
  /** What link previews show for a page without an image of its own: a file in the public folder, or a full address. */
  image?: string
  /** The announcement above the header. */
  banner?: { text: string; href?: string }
  /** The links in the header. */
  links: { title: string; href: string; section?: string }[]
  /** The GitHub repository's address. */
  repo?: string
  /** The projects, with the URL each one starts at. A site without `projects` has one, named "default". */
  projects: { name: string; title: string; url: string }[]
  /** The blog's URL, when the site has one. */
  blog?: string
  /** The blog's RSS feed. Missing without a blog, or without the site's address, which a feed needs. */
  feed?: string
  /** The changelog's URL, when the site has one. */
  changelog?: string
  /** Where answers to "Was this page helpful?" go. */
  feedback?: string
  /** Where Ask AI sends questions. */
  ask?: string
}

/** Whether an address is a path on this site, which gets the base path. `//example.com` is another site. */
export const isPath = (href: string) => /^\/(?!\/)/.test(href)

export type NavProps = { items: NavItem[]; current: string; base: string }

/** Tells the site's analytics file, if there is one, that something happened. */
export function track(name: string, data: Record<string, unknown> = {}) {
  document.dispatchEvent(new CustomEvent("docpine:event", { detail: { name, data } }))
}
