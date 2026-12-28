import type { SearchDoc } from "@docpine/core"
import { createSearch, type SearchHit } from "@docpine/core/search"

/** Where the MCP server and Ask AI get the docs from. */
export type DocsSource = {
  search: (query: string, options?: { project?: string; limit?: number }) => Promise<SearchHit[]>
  /** The page's Markdown, or undefined when there is no such page. */
  read: (url: string) => Promise<string | undefined>
  pages: () => Promise<{ title: string; url: string; project: string }[]>
}

/** Accepts what people and agents paste: a full address, a `.md` link, a heading. */
export function pageUrl(input: string, base = "") {
  const path = (URL.parse(input)?.pathname ?? input.split(/[?#]/)[0]!).replace(/\.md$/, "").replace(/\/+$/, "")
  const url = base && (path === base || path.startsWith(`${base}/`)) ? path.slice(base.length) : path

  if (!url || url === "/index") return "/"

  return url.startsWith("/") ? url : `/${url}`
}

export function pagesOf(docs: SearchDoc[]) {
  // Each page has one entry without a heading, whose id is the page's URL.
  return docs
    .filter((doc) => !doc.heading && !doc.id.includes("#"))
    .map(({ title, id, project }) => ({ title, url: id, project }))
}

/** A site that doesn't answer shouldn't keep the reader waiting. */
const patience = 10_000

/** Reads a deployed Docpine site, so a handler needs no files next to it. */
export function remoteDocs(site: string, { maxAge = 5 * 60_000 }: { maxAge?: number } = {}): DocsSource {
  const address = site.replace(/\/+$/, "")
  const base = new URL(address).pathname.replace(/\/+$/, "")
  let loaded:
    | { at: number; docs: Promise<{ search: ReturnType<typeof createSearch>; pages: ReturnType<typeof pagesOf> }> }
    | undefined

  const load = () => {
    if (loaded && Date.now() - loaded.at < maxAge) return loaded.docs

    const docs = fetch(`${address}/search.json`, { signal: AbortSignal.timeout(patience) }).then(async (response) => {
      if (!response.ok) throw new Error(`${address}/search.json answered ${response.status}`)

      const list = (await response.json()) as SearchDoc[]

      return { search: createSearch(list), pages: pagesOf(list) }
    })
    const entry = { at: Date.now(), docs }
    loaded = entry
    // The next request tries again instead of getting the same error for minutes.
    docs.catch(() => loaded === entry && (loaded = undefined))

    return docs
  }

  return {
    search: async (query, options) => (await load()).search(query, options),
    pages: async () => (await load()).pages,
    async read(input) {
      const url = pageUrl(input, base)

      // Only pages of this site, whatever address was asked for.
      if (!(await load()).pages.some((page) => page.url === url)) return undefined

      const response = await fetch(`${address}${url === "/" ? "/index" : encodeURI(url)}.md`, {
        signal: AbortSignal.timeout(patience),
      })

      return response.ok ? response.text() : undefined
    },
  }
}
