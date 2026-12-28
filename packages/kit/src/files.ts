import { existsSync } from "node:fs"
import path from "node:path"

import { flattenNav, isListed } from "@docpine/core"

import { markdownUrl, pageMarkdown, searchDocs, type Site } from "./site.js"

/** The files that go next to the pages, by URL. Each is made when it's asked for. */
export function siteFiles(site: Site): Map<string, () => Promise<string>> {
  const { info } = site
  const address = info.origin + info.base
  const files = new Map<string, () => Promise<string>>()
  const pages = site.pages.filter(isListed)

  files.set("/search.json", async () => JSON.stringify(await searchDocs(site)))
  files.set("/llms.txt", () => Promise.resolve(llmsIndex(site)))
  files.set("/llms-full.txt", async () =>
    (await Promise.all(pages.map((page) => pageMarkdown(site, page)))).join("\n---\n\n")
  )

  // A sitemap needs full addresses.
  if (info.origin)
    files.set("/sitemap.xml", () =>
      Promise.resolve(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
          .map(
            ({ url, updatedAt }) =>
              `  <url><loc>${escape(encodeURI(address + url))}</loc>${updatedAt ? `<lastmod>${updatedAt}</lastmod>` : ""}</url>`
          )
          .join("\n")}\n</urlset>\n`
      )
    )

  if (info.feed) files.set(info.feed, () => Promise.resolve(blogFeed(site)))

  for (const page of site.pages) files.set(markdownUrl(page.url), () => pageMarkdown(site, page))

  return files
}

/** Whether the project's own file in `public/` is used instead. Search and the sitemap have to match the pages. */
export const isReplaced = (root: string, url: string) =>
  url !== "/search.json" && url !== "/sitemap.xml" && existsSync(path.join(root, "public", url))

function blogFeed({ info, pages }: Site) {
  const address = info.origin + info.base
  const items = pages
    .filter((page) => page.kind === "blog" && page.source && isListed(page))
    .map(({ url, title, description, tags = [], frontmatter: { date, author } }) => {
      const authors = [author ?? []].flat().map((name) => `\n      <dc:creator>${escape(String(name))}</dc:creator>`)
      const categories = tags.map(({ name }) => `\n      <category>${escape(name)}</category>`)
      const link = escape(encodeURI(address + url))

      return `    <item>
      <title>${escape(title)}</title>
      <link>${link}</link>
      <guid>${link}</guid>${date ? `\n      <pubDate>${new Date(String(date)).toUTCString()}</pubDate>` : ""}${[...authors, ...categories].join("")}${
        description ? `\n      <description>${escape(description)}</description>` : ""
      }
    </item>\n`
    })

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escape(info.title)} blog</title>
    <link>${escape(encodeURI(`${address}${info.blog}`))}</link>
    <description>${escape(info.description ?? `Posts from ${info.title}`)}</description>
    <atom:link href="${escape(encodeURI(`${address}${info.feed}`))}" rel="self" type="application/rss+xml"/>
${items.join("")}  </channel>
</rss>
`
}

/** The page a redirect leaves behind. It works on any static host and without scripts. */
export function redirectPage(site: Site, to: string) {
  const target = to.startsWith("/") ? encodeURI(site.info.base + to) : to
  const safe = escape(target)

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Moved</title><meta http-equiv="refresh" content="0; url=${safe}"><meta name="robots" content="noindex"><link rel="canonical" href="${escape(to.startsWith("/") ? site.info.origin + target : to)}"></head><body><p>This page moved to <a href="${safe}">${safe}</a>.</p></body></html>\n`
}

function llmsIndex(site: Site) {
  const { info } = site
  const address = info.origin + info.base
  const line = (url: string, title: string, description?: string) =>
    `- [${title}](${encodeURI(address + markdownUrl(url))})${description ? `: ${description}` : ""}`
  const pages = site.pages.filter(isListed)
  const byUrl = new Map(pages.map((page) => [page.url, page]))
  const sections = [
    ...info.projects.map((project) => {
      const inSidebar = flattenNav(site.navs[project.name] ?? []).map((item) => item.url)
      const others = pages.filter((page) => page.project === project.name && !inSidebar.includes(page.url))

      return {
        title: info.projects.length > 1 ? project.title : "Docs",
        lines: [...others.map((page) => page.url), ...inSidebar].map((url) =>
          line(url, byUrl.get(url)!.title, byUrl.get(url)!.description)
        ),
      }
    }),
    {
      title: "Blog",
      lines: pages
        .filter((page) => page.kind === "blog" && page.source)
        .map((page) => line(page.url, page.title, page.description)),
    },
    {
      title: "Optional",
      lines: pages
        .filter((page) => page.kind === "changelog")
        .map((page) => line(page.url, page.title, page.description)),
    },
  ]

  return [
    `# ${info.title}`,
    info.description && `> ${info.description}`,
    ...sections
      .filter((section) => section.lines.length)
      .map(({ title, lines }) => `## ${title}\n\n${lines.join("\n")}`),
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n")
}

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")
