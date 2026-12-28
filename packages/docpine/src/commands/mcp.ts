import { createSearch } from "@docpine/core"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"

import { loadConfig } from "../config.js"
import { createDocsServer } from "../server/mcp.js"
import { pagesOf, pageUrl, type DocsSource } from "../server/docs-source.js"
import { loadSite, pageMarkdown, searchDocs, type Site } from "../site.js"

/** Serves the docs in this folder over stdio. Stdout belongs to the protocol, so nothing else may print there. */
export async function mcp(root: string) {
  const config = await loadConfig(root)
  let site: Site | undefined
  let at = 0
  let current:
    Promise<{ site: Site; search: ReturnType<typeof createSearch>; pages: ReturnType<typeof pagesOf> }> | undefined

  // An agent may be editing these same files, so they're read again after a moment.
  const load = () => {
    if (!current || Date.now() - at > 2000) {
      // The moment starts once they're read, so a slow read never has a second one next to it.
      at = Infinity
      site?.compiler.types.reset()
      current = loadSite(config, site).then(async (loaded) => {
        site = loaded
        const docs = await searchDocs(loaded)

        return { site: loaded, search: createSearch(docs), pages: pagesOf(docs) }
      })
      current.then(
        () => (at = Date.now()),
        () => (current = undefined)
      )
    }

    return current
  }

  const docs: DocsSource = {
    search: async (query, options) => (await load()).search(query, options),
    pages: async () => (await load()).pages,
    async read(input) {
      const { site } = await load()
      const url = pageUrl(input, site.info.base)
      const page = site.pages.find((item) => item.url === (site.redirects[url] ?? url))

      return page && pageMarkdown(site, page)
    },
  }
  await createDocsServer(docs, config.title).connect(new StdioServerTransport())
}
