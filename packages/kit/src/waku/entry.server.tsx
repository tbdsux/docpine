import { navs, pages, redirects, site } from "virtual:docpine/site"
import { createPages } from "waku"
import { ErrorBoundary } from "waku/router/client"

import { DocsPage } from "../runtime/docs-page.js"
import { Document } from "../runtime/document.js"
import { NotFoundPage } from "../runtime/not-found-page.js"
import adapter from "./adapter.js"
import { Navigation } from "./navigation.js"

export default adapter(
  createPages(async ({ createPage, createRoot }) => {
    createRoot({
      render: "static",
      component: ({ children }) => (
        <ErrorBoundary>
          <Document site={site}>
            {children}
            <Navigation redirects={redirects} />
          </Document>
        </ErrorBoundary>
      ),
    })

    // Every page is static, so the paths are only known once the content is read.
    for (const entry of pages)
      createPage({
        render: "static",
        path: entry.page.url as "/",
        component: () => <DocsPage {...entry} site={site} navs={navs} pages={pages} />,
      })

    createPage({ render: "static", path: "/404" as "/", component: () => <NotFoundPage site={site} /> })

    return []
  })
)
