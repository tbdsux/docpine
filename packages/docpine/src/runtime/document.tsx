import "virtual:docpine/styles.css"

import { bannerScript } from "@docpine/ui/banner-script"
import type { SiteInfo } from "@docpine/ui/site"
import { themeScript } from "@docpine/ui/theme-script"
import type { ReactNode } from "react"
import Head from "virtual:docpine/component/Head"

export function Document({ site, children }: { site: SiteInfo; children: ReactNode }) {
  return (
    // The script below sets classes on <html> before React runs.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:site_name" content={site.title} />
        {site.icon && <link rel="icon" href={`${site.base}/${site.icon}`} />}
        {site.feed && (
          <link rel="alternate" type="application/rss+xml" title={`${site.title} blog`} href={site.base + site.feed} />
        )}
        <script
          dangerouslySetInnerHTML={{ __html: themeScript + (site.banner ? `;${bannerScript(site.banner.text)}` : "") }}
        />
        {import.meta.viteRsc.loadCss()}
        <Head site={site} />
      </head>
      <body>{children}</body>
    </html>
  )
}
