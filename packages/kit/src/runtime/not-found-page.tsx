import type { SiteInfo } from "@docpine/ui/site"
import NotFound from "virtual:docpine/component/NotFound"

import { Shell } from "./shell.js"

export function NotFoundPage({ site }: { site: SiteInfo }) {
  return (
    <Shell site={site} current="/404" project={site.projects[0]?.name ?? ""}>
      <title>{`Page not found – ${site.title}`}</title>
      <meta name="robots" content="noindex" />
      <main id="content" className="min-w-0 flex-1 px-4 sm:px-6">
        <NotFound site={site} />
      </main>
    </Shell>
  )
}
