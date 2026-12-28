import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, expect, it, vi } from "vitest"

import { resolveConfig, type Config } from "../../docpine/dist/config.js"
import { loadSite } from "../../docpine/dist/site.js"
import { changelogFeed } from "../dist/index.js"

afterEach(() => vi.unstubAllGlobals())

/** Goes through a real site, because the feed depends on how the changelog's page is made. */
async function feed(changelogs: Record<string, string>, config: Partial<Config> = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "docpine-feed-"))
  await mkdir(path.join(root, "docs"))
  await writeFile(path.join(root, "docs/index.mdx"), "Hi\n")

  for (const [name, text] of Object.entries(changelogs)) await writeFile(path.join(root, name), text)

  const changelog = Object.keys(changelogs)
  const all = { title: "Acme", site: "https://a.dev/docs", plugins: [changelogFeed()], changelog, ...config }
  const site = await loadSite(resolveConfig(all, root, path.join(root, "docpine.config.ts")))
  const text = String((await site.files.get("/changelog/rss.xml")?.()) ?? "")
  const read = (item: string, tag: string) =>
    new RegExp(`<${tag}>([^]*?)</${tag}>`)
      .exec(item)?.[1]
      ?.replaceAll("&lt;", "<")
      .replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&")
  const items = [...text.matchAll(/<item>[^]*?<\/item>/g)].map(([item]) => ({
    title: read(item, "title"),
    link: read(item, "link"),
    date: read(item, "pubDate"),
    html: read(item, "description"),
  }))

  return { site, text, items }
}

it("has an item for each version, with its notes and a link to it", async () => {
  const { site, items } = await feed({
    "CHANGELOG.md":
      "# @acme/sdk\n\n## 1.1.0\n\n### Minor Changes\n\n- a1: Add `retry` for <Network> & more. [Read on](/)\n\n## 1.0.0\n\n### Minor Changes\n\n- First\n",
  })
  expect(site.problems).toEqual([])
  expect(items).toEqual([
    {
      title: "Acme 1.1.0",
      link: "https://a.dev/docs/changelog#110",
      date: undefined,
      html: expect.stringMatching(
        /^<h3>Minor Changes<\/h3>\n<ul>\n<li>a1: Add <code>retry<\/code> for .* more\. <a href="https:\/\/a\.dev\/docs\/">Read on<\/a><\/li>\n<\/ul>$/
      ),
    },
    {
      title: "Acme 1.0.0",
      link: "https://a.dev/docs/changelog#100",
      date: undefined,
      html: expect.stringContaining("First"),
    },
  ])
  expect(site.pages.every((page) => JSON.stringify(page.frontmatter.head).includes('"/docs/changelog/rss.xml"'))).toBe(
    true
  )
})

it("names the package when there are several, and links to its own version", async () => {
  const { items } = await feed({
    "a.md": "# @acme/a\n\n## 1.0.0\n\n### Patch Changes\n\n- One\n",
    "b.md": "# @acme/b\n\nAbout b.\n\n## 1.0.0\n\n- Two\n",
  })
  expect(items.map(({ title, link }) => [title, link])).toEqual([
    ["@acme/a 1.0.0", "https://a.dev/docs/changelog#100"],
    ["@acme/b 1.0.0", "https://a.dev/docs/changelog#100-1"],
  ])
  expect(items[0]!.html).toContain("Patch Changes")
  expect(items[0]!.html).not.toContain("About b")
})

it("takes the date and the name of a GitHub release", async () => {
  const release = (name: string, day: string, body: string) => ({
    tag_name: "v0",
    name,
    body,
    published_at: `${day}T00:00:00Z`,
    draft: false,
  })
  const releases = [
    release("Spring release", "2026-03-14", "## 2.0 breaks this\n\nText"),
    release("v1.0.0", "2026-01-02", "First"),
  ]
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(releases)))
  const { items } = await feed({}, { changelog: { github: "acme/feed" } })
  expect(items.map(({ title, date }) => [title, date])).toEqual([
    ["Spring release", "Sat, 14 Mar 2026 00:00:00 GMT"],
    ["Acme v1.0.0", "Fri, 02 Jan 2026 00:00:00 GMT"],
  ])
  expect(items[0]!.html).toBe("<h3>2.0 breaks this</h3>\n<p>Text</p>")
})

it("says what it needs", async () => {
  expect((await feed({ "a.md": "## 1.0.0\n" }, { changelog: undefined })).site.problems[0]!.message).toContain(
    "set `changelog`"
  )
  expect((await feed({ "a.md": "## 1.0.0\n" }, { site: undefined })).site.problems[0]!.message).toContain("set `site`")
})
