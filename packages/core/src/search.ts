import MiniSearch from "minisearch"

import type { SearchDoc } from "./types.js"

export type SearchHit = SearchDoc & { excerpt: string }

/** Indexes the search docs. Runs in the browser, in the MCP server and in Ask AI. */
export function createSearch(docs: SearchDoc[]) {
  const byId = new Map(docs.map((doc) => [doc.id, doc]))
  const index = new MiniSearch<SearchDoc>({
    // `page` is the title again, but only for a page itself. A search for its name
    // then finds the page first, and its sections only help when a word is theirs.
    fields: ["page", "heading", "title", "text"],
    extractField: (doc, field) => (field === "page" ? (doc.heading ? "" : doc.title) : doc[field as keyof SearchDoc]),
    // Splits camelCase too, so "options" finds UploadOptions, which stays findable whole.
    tokenize: (text) =>
      text
        .split(/[^\p{L}\p{N}_$]+/u)
        .flatMap((word) => {
          const parts = word.split(/(?<=\p{Ll})(?=\p{Lu})|_/u)

          return parts.length > 1 ? [word, ...parts] : [word]
        })
        .filter(Boolean),
    searchOptions: {
      // Sections have no `page`, so any title counts as a long one and scores low. The boost makes up for that.
      boost: { page: 20, heading: 3 },
      prefix: true,
      fuzzy: (term) => (term.length > 4 ? 0.25 : false),
      // A whole word beats the start of a longer one. A typo is only a guess, so even in a
      // title (20 × 0.005) it has to stay below a real match in the text.
      weights: { prefix: 0.2, fuzzy: 0.005 },
      combineWith: "AND",
    },
  })
  // Two pages at one address are reported as a problem, and shouldn't also stop every search.
  index.addAll([...byId.values()])

  return (query: string, { project, limit = 20 }: { project?: string; limit?: number } = {}): SearchHit[] => {
    const filter = project ? (hit: { id: string }) => byId.get(hit.id)!.project === project : undefined
    let hits = index.search(query, { filter })

    // A question has words no single section holds, so fall back to any of them.
    if (!hits.length) hits = index.search(query, { filter, combineWith: "OR" })

    return hits.slice(0, limit).map((hit) => {
      const doc = byId.get(hit.id as string)!

      return { ...doc, excerpt: excerpt(doc.text, hit.queryTerms) }
    })
  }
}

function excerpt(text: string, terms: string[], length = 160) {
  const lower = text.toLowerCase()
  const at = Math.min(...terms.map((term) => lower.indexOf(term)).filter((index) => index >= 0), text.length)

  if (text.length <= length) return text

  const start = at === text.length || at < length / 2 ? 0 : text.lastIndexOf(" ", at - 40) + 1
  const end = start + length >= text.length ? text.length : text.lastIndexOf(" ", start + length)

  return (start > 0 ? "…" : "") + text.slice(start, end > start ? end : start + length) + (end < text.length ? "…" : "")
}
