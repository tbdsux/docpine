import type { Page, SiteInfo } from "@docpine/kit"
import { expect, it } from "vitest"

import { structuredData } from "../dist/index.js"

const site = { title: "Acme", origin: "https://a.dev", base: "/docs", description: "The site" } as SiteInfo
const page = (url: string, more: Partial<Page> = {}) =>
  ({ url, title: `Page ${url}`, kind: "doc", source: "a.mdx", frontmatter: {}, ...more }) as Page

async function graphs(pages: Page[], info = site) {
  await structuredData().setup({ site: info, pages, root: "" })

  return pages.map((item) => {
    const [tag] = (item.frontmatter.head as { jsonLd: { "@graph": object[] } }[] | undefined) ?? []

    return tag && (JSON.parse(JSON.stringify(tag.jsonLd))["@graph"] as object[])
  })
}

it("describes the site, its docs and its posts", async () => {
  const [home, doc, post, lists] = await graphs([
    page("/"),
    page("/a b", { updatedAt: "2026-02-01", description: "Text" }),
    page("/blog/x", { kind: "blog", frontmatter: { date: "2026-01-05", author: ["Ada", "Bo"], image: "/x.png" } }),
    page("/blog", { kind: "blog", source: undefined }),
  ])
  expect(home).toEqual([{ "@type": "WebSite", name: "Acme", url: "https://a.dev/docs/", description: "The site" }])
  expect(doc![0]).toEqual({
    "@type": "TechArticle",
    headline: "Page /a b",
    description: "Text",
    url: "https://a.dev/docs/a%20b",
    dateModified: "2026-02-01",
  })
  expect(post![0]).toMatchObject({
    "@type": "BlogPosting",
    datePublished: "2026-01-05",
    image: "https://a.dev/docs/x.png",
    author: [
      { "@type": "Person", name: "Ada" },
      { "@type": "Person", name: "Bo" },
    ],
  })
  expect(lists).toMatchObject([{ "@type": "BreadcrumbList" }])
})

it("lists the pages above a page, skipping folders without one", async () => {
  const [, , deep] = await graphs([page("/"), page("/guides"), page("/guides/setup/install")])
  expect(deep![1]).toEqual({
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Acme", item: "https://a.dev/docs/" },
      { "@type": "ListItem", position: 2, name: "Page /guides", item: "https://a.dev/docs/guides" },
      {
        "@type": "ListItem",
        position: 3,
        name: "Page /guides/setup/install",
        item: "https://a.dev/docs/guides/setup/install",
      },
    ],
  })
  // One page alone isn't a trail.
  expect((await graphs([page("/guides/install")]))[0]).toHaveLength(1)
})

it("leaves unlisted pages alone, and needs the site's address", async () => {
  expect(await graphs([page("/a", { frontmatter: { unlisted: true } })])).toEqual([undefined])
  await expect(graphs([], { ...site, origin: "" })).rejects.toThrow("set `site`")
})
