import type { SiteInfo } from "./site.js"

export function NotFound({ site }: { site: SiteInfo }) {
  return (
    <div className="flex flex-col items-start gap-3 py-16">
      <p className="text-sm text-muted-foreground">404</p>
      <h1 className="text-3xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-muted-foreground">The page may have moved. Search for it, or start from the beginning.</p>
      <a href={`${site.base}/`} className="button mt-2">
        Go to the home page
      </a>
    </div>
  )
}
