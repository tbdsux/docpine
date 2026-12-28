import type { SiteInfo } from "./site.js"

/** The site's name in the header. Override it to show a logo. */
export function Logo({ site }: { site: SiteInfo }) {
  return <span className="font-semibold tracking-tight">{site.title}</span>
}
