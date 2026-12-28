import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { Banner } from "../dist/banner.js"
import { MainLinks } from "../dist/main-links.js"
import { ControlsContext } from "../dist/preview-context.js"
import { PreviewSlot } from "../dist/preview-slot.js"
import { Sidebar } from "../dist/sidebar.js"
import type { SiteInfo } from "../dist/site.js"

const site: SiteInfo = { title: "A", origin: "", base: "/docs", links: [], projects: [] }
const hrefs = (html: string) => [...html.matchAll(/ href="([^"]+)"/g)].map(([, href]) => href)

describe("links", () => {
  it("get the base path only when they lead to this site", () => {
    const links = [
      { title: "Own", href: "/a" },
      { title: "Other", href: "//cdn.example.com/a" },
      { title: "Full", href: "https://example.com" },
    ]
    const expected = ["/docs/a", "//cdn.example.com/a", "https://example.com"]
    expect(hrefs(renderToStaticMarkup(createElement(MainLinks, { site: { ...site, links }, current: "/" })))).toEqual(
      expected
    )
    const sidebar = renderToStaticMarkup(createElement(Sidebar, { items: links, current: "/", base: "/docs" }))
    expect(hrefs(sidebar)).toEqual(expected)
    // The icon says that a link leaves the site.
    expect(sidebar.match(/<svg/g)).toHaveLength(2)
    expect(
      links.flatMap(({ title: text, href }) =>
        hrefs(renderToStaticMarkup(createElement(Banner, { site: { ...site, banner: { text, href } } })))
      )
    ).toEqual(expected)
  })
  it("in the header mark only the closest one as current", () => {
    const links = [
      { title: "Docs", href: "/docs" },
      { title: "Plugins", href: "/docs/plugins" },
      { title: "Guides", href: "/docs/guides/install", section: "/docs/guides" },
      { title: "Site", href: "https://example.com/docs" },
    ]
    const marked = (current: string) => {
      const html = renderToStaticMarkup(createElement(MainLinks, { site: { ...site, links }, current }))

      return [...html.matchAll(/aria-current="true"[^>]*>([^<]+)/g)].map(([, title]) => title)
    }

    expect(marked("/docs")).toEqual(["Docs"])
    expect(marked("/docs/start/create")).toEqual(["Docs"])
    expect(marked("/docs/plugins")).toEqual(["Plugins"])
    expect(marked("/docs/plugins/write")).toEqual(["Plugins"])
    expect(marked("/docs/guides/upload")).toEqual(["Guides"])
    expect(marked("/")).toEqual([])
  })
  it("to the blog and the changelog are there once, where the site puts them", () => {
    const links = [
      { title: "News", href: "/blog" },
      { title: "Docs", href: "/" },
    ]
    const all = { ...site, links, blog: "/blog", changelog: "/changelog" }
    const html = renderToStaticMarkup(createElement(MainLinks, { site: all, current: "/blog/a" }))
    expect(hrefs(html)).toEqual(["/docs/blog", "/docs/", "/docs/changelog"])
    expect(html).toContain(">News<")
  })
})

it("a changed control has the colors of the site's code theme", () => {
  const value = {
    controls: { size: { type: "text" as const, default: "sm" } },
    values: { size: "lg" },
  }
  const slot = createElement(PreviewSlot, { control: "size", kind: "attribute", attribute: "size", children: "" })
  const html = renderToStaticMarkup(createElement(ControlsContext, { value }, slot))
  expect(html).toMatch(/var\(--code-literal,[^>]*> size</)
  expect(html).toMatch(/var\(--code-string,[^>]*>=&quot;lg&quot;</)
})
