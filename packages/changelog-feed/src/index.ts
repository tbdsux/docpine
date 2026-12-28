import { parseMarkdown } from "@docpine/core"
import type { Page, Plugin, SiteInfo } from "@docpine/kit"
import { toHtml } from "hast-util-to-html"
import type { RootContent } from "mdast"
import { toHast } from "mdast-util-to-hast"
import { toString } from "mdast-util-to-string"

type Version = { title: string; id?: string; notes: RootContent[] }

const feed = "/changelog/rss.xml"

/** Adds an RSS feed of new versions, made from the site's changelog. */
export function changelogFeed(): Plugin {
  return {
    name: "changelog-feed",
    setup({ site, pages }) {
      const changelog = pages.find((page) => page.kind === "changelog")

      if (!changelog) throw new Error("set `changelog` in the config, which the feed is made from")

      if (!site.origin) throw new Error("set `site` in the config, because a feed needs full addresses")

      const link = {
        rel: "alternate",
        type: "application/rss+xml",
        title: `${site.title} changelog`,
        href: site.base + feed,
      }

      // Feed readers find it from the address of any page.
      for (const page of pages) page.frontmatter.head = [...((page.frontmatter.head as object[]) ?? []), { link }]

      return { files: { [feed]: async ({ markdown }) => rss(site, changelog, await markdown(changelog)) } }
    },
  }
}

function rss(site: SiteInfo, changelog: Page, text: string) {
  const address = site.origin + site.base
  const items = versionsOf(text, changelog, site).map(({ title, id, notes }) => {
    const link = escape(encodeURI(`${address}${changelog.url}${id ? `#${id}` : ""}`))
    // GitHub releases have their date on the first line. Changesets doesn't write one.
    const date = notes[0] && /^\d{4}-\d{2}-\d{2}$/.exec(toString(notes[0]))?.[0]
    const html = toHtml(toHast({ type: "root", children: date ? notes.slice(1) : notes }))

    return `    <item>
      <title>${escape(title)}</title>
      <link>${link}</link>
      <guid>${link}</guid>${date ? `\n      <pubDate>${new Date(date).toUTCString()}</pubDate>` : ""}
      <description>${escape(html.replace(/ (href|src)="\/(?!\/)/g, ` $1="${site.origin}/`))}</description>
    </item>\n`
  })

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escape(site.title)} changelog</title>
    <link>${escape(encodeURI(address + changelog.url))}</link>
    <description>New versions of ${escape(site.title)}</description>
    <atom:link href="${escape(encodeURI(address + feed))}" rel="self" type="application/rss+xml"/>
${items.join("")}  </channel>
</rss>
`
}

const isVersion = (text: string) => /^v?\d+\.\d+/.test(text)

function versionsOf(text: string, changelog: Page, site: SiteInfo) {
  const { children } = parseMarkdown(text, "md")
  const has = (depth: number) =>
    children.some((node) => node.type === "heading" && node.depth === depth && isVersion(toString(node)))
  // With several packages, their names are at level two and the versions below them.
  const level = !has(2) && has(3) ? 3 : 2
  const versions: Version[] = []
  let current: Version | undefined
  let owner = site.title
  let heading = 0

  for (const node of children) {
    if (node.type !== "heading" || (node.depth !== 2 && node.depth !== 3)) {
      current?.notes.push(node)

      continue
    }

    const title = toString(node)
    // The page has the same headings, in the same order.
    const id = changelog.headings[heading++]?.id

    if (node.depth === level) {
      current = { title: isVersion(title) ? `${owner} ${title}` : title, id, notes: [] }
      versions.push(current)
    } else if (node.depth === 2) {
      owner = title
      current = undefined
    } else current?.notes.push(node)
  }

  return versions
}

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")
