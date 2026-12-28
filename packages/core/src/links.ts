import path from "node:path"

import type { Problem, SourcePage } from "./types.js"

export type LinkTargets = {
  pages: SourcePage[]
  /** Old URL to new URL. */
  redirects?: Record<string, string>
  /** Whether a URL is a file in the public folder or one Docpine writes. */
  isFile?: (url: string) => boolean
}

const external = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i

export type ResolvedLink = { url: string; problem?: undefined } | { url: string; problem: string }

/**
 * Returns a function that turns an href from a page into a site URL, and says what's wrong with it.
 * A link that isn't in a page, such as one in the header, has no `from`.
 */
export function createLinkResolver(targets: LinkTargets) {
  const byUrl = new Map(targets.pages.map((page) => [page.url, page]))
  const byPath = new Map(targets.pages.map((page) => [`${page.project}:${page.path}`, page]))

  return (from: SourcePage | undefined, href: string): ResolvedLink => {
    if (external.test(href) || !href) return { url: href }

    const [, target = "", query = "", hash = ""] = /^([^?#]*)(\?[^#]*)?(#.*)?$/s.exec(href)!

    let page: SourcePage | undefined
    let url: string

    if (!target) {
      if (!from) return { url: href }

      page = from
      url = ""
    } else if (target.startsWith("/")) {
      const plain = decode(target).replace(/(.)\/$/, "$1")
      url = targets.redirects?.[plain] ?? plain

      if (external.test(url)) return { url }

      page = byUrl.get(url)

      if (!page && targets.isFile?.(url)) return { url: href }
    } else if (!from) {
      return { url: href, problem: `it must start with "/" or be a full address` }
    } else {
      // Relative links follow the files, as they do on GitHub.
      const file = path.posix
        .join(path.posix.dirname(from.path), decode(target))
        .replace(/\/$/, "")
        .replace(/\.mdx?$/, "")
      const find = (name: string) => byPath.get(`${from.project}:${name}`)
      page = find(file) ?? find(path.posix.join(file, "index"))
      url = page?.url ?? target
    }

    if (!page) return { url: href, problem: `no page or file at ${target}` }

    const id = decode(hash.slice(1))

    if (id && !page.ids.includes(id))
      return {
        url: url + query + hash,
        problem: `no heading "#${id}" ${page === from ? "on this page" : `on ${page.url}`}`,
      }

    return { url: url + query + hash }
  }
}

export function checkLinks(targets: LinkTargets): Problem[] {
  const resolve = createLinkResolver(targets)
  const problems: Problem[] = []

  for (const page of targets.pages)
    for (const { href, line, column } of page.links) {
      const { problem } = resolve(page, href)

      if (problem)
        problems.push({
          file: page.source ?? page.url,
          // A generated page has no file to point into.
          ...(page.source && { line, column }),
          message: `broken link "${href}": ${problem}`,
        })
    }

  return problems
}

/** Two files that end up at one URL. */
export function checkDuplicates(pages: SourcePage[]): Problem[] {
  const seen = new Map<string, SourcePage>()

  return pages.flatMap((page) => {
    const first = seen.get(page.url)

    if (!first) {
      seen.set(page.url, page)

      return []
    }

    return {
      file: page.source ?? page.id,
      message: `${page.url} is already taken by ${first.source ?? first.id}`,
    }
  })
}

function decode(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
