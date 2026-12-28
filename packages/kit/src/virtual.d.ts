declare module "virtual:docpine/site" {
  import type { NavFolder, NavItem, Page } from "@docpine/core"
  import type { SiteInfo } from "@docpine/ui/site"
  import type { ComponentType } from "react"

  export type SitePage = {
    page: Page
    trail: NavFolder[]
    previous?: { title: string; url: string }
    next?: { title: string; url: string }
    editUrl?: string
    markdown: string
    /** The posts to list on this page, by URL. */
    posts?: string[]
    load: () => Promise<{ default: ComponentType }>
  }
  export const site: SiteInfo
  export const navs: Record<string, NavItem[]>
  export const pages: SitePage[]
  export const redirects: Record<string, string>
}

declare module "virtual:docpine/events" {
  // Both are missing on a site without an analytics file.
  /** Sends a page view to the site's analytics file. */
  export const report: ((path: string) => void) | undefined
  /** Sends it what else happens, until the function it returns is called. */
  export const listen: (() => () => void) | undefined
}

declare module "virtual:docpine/styles.css"

declare module "virtual:docpine/component/*" {
  import type { ComponentType } from "react"
  // Overrides take the same props, which each use below states.
  const component: ComponentType<any>
  export default component
}

interface ImportMeta {
  readonly env: { readonly BASE_URL: string }
  readonly viteRsc: { loadCss(): import("react").ReactNode }
}
