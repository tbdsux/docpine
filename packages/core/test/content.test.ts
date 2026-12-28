import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import {
  buildNav,
  checkDuplicates,
  checkLinks,
  createLinkResolver,
  createPage,
  findTrail,
  flattenNav,
  isInside,
  lastUpdated,
  loadContent,
  parseMarkdown,
  readingTime,
  type Meta,
} from "@docpine/core"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

let root: string
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "docpine-core-"))
})
afterEach(() => rm(root, { recursive: true, force: true }))

async function write(files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true })
    await writeFile(path.join(root, name), text)
  }
}

const load = (metas: Record<string, Meta> = {}, options = {}) =>
  loadContent({
    root,
    dir: "docs",
    loadMeta: async (file) => metas[path.relative(path.join(root, "docs"), file)],
    ...options,
  })

describe("frontmatter", () => {
  const problems = (text: string, kind?: "blog") =>
    createPage({ path: "a", text, format: "mdx", file: "a.mdx", kind }).problems

  it("points at the line of a wrong value", () => {
    expect(problems("---\ntitle: Fine\ndescription: 3\n---\n")).toEqual([
      { file: "a.mdx", line: 3, column: 1, message: "frontmatter `description` must be text" },
    ])
  })
  it("takes an image from public/ or a full address", () => {
    const image = (value: string) => problems(`---\nimage: ${value}\n---\n`).map((problem) => problem.message)
    expect([...image("/share.png"), ...image("https://cdn.a.dev/share.png")]).toEqual([])

    for (const value of ["share.png", "./share.png", "//cdn.a.dev/share.png", "3"])
      expect(image(value), value).toEqual([expect.stringContaining("frontmatter `image` must be a file in public/")])
  })
  it("wants names in a list of authors, and names for a tag's values", () => {
    const message = (line: string) => problems(`---\n${line}\n---\n`)[0]?.message
    expect(message("author: []")).toMatch(/`author` must be text, or a list of names/)
    expect(message("author: [Ada, Lin]")).toBeUndefined()
    expect(message('head:\n  - meta: ["a", "b"]')).toMatch(/`head` must be a list of/)
  })
  it("checks the fields that change how a page is shown", () => {
    const message = (line: string) => problems(`---\n${line}\n---\n`)[0]?.message

    for (const line of [
      "draft: true",
      "unlisted: false",
      "sidebar: false",
      "outline: false",
      "outline: 4",
      "previous: false",
      "slug: /",
      "slug: /start/install",
      "slug: v1.2",
      "tags: [C++, 日本語]",
      "author: [Ada, Grace]",
      'head: [{ meta: { name: author, content: "Ada" } }]',
      'head: [{ jsonLd: { "@type": Product, offers: { price: 5 } } }]',
    ])
      expect(message(line), line).toBeUndefined()

    for (const line of [
      'draft: "yes"',
      "outline: 1",
      "outline: true",
      "next: true",
      "next: https://a.dev",
      "slug: ../up",
      "slug: a b",
      "slug: /a/",
      'tags: ["++"]',
      "tags: release",
      "author: [Ada, 3]",
      "head: [{ script: { src: /a.js } }]",
      "head: [{ jsonLd: text }]",
      "head: [{ meta: { name: keywords, content: a, b } }]",
    ])
      expect(message(line), line).toMatch(/^frontmatter `\w+` must be/)
  })
  it("checks the pages that `previous` and `next` name", () => {
    const { page } = createPage({
      path: "a",
      text: "---\nprevious: false\nnext: ./gone.mdx\n---\n",
      format: "mdx",
      file: "a.mdx",
      source: "a.mdx",
    })
    expect(checkLinks({ pages: [page] })).toEqual([
      { file: "a.mdx", line: 3, column: 1, message: 'broken link "./gone.mdx": no page or file at ./gone.mdx' },
    ])
  })
  it("points at the line of an image that isn't there", () => {
    const { page } = createPage({
      path: "a",
      text: "---\ntitle: A\nimage: /gone.png\n---\n",
      format: "mdx",
      file: "a.mdx",
      source: "a.mdx",
    })
    expect(checkLinks({ pages: [page], isFile: (url) => url === "/gone.png" })).toEqual([])
    expect(checkLinks({ pages: [page] })).toEqual([
      { file: "a.mdx", line: 3, column: 1, message: 'broken link "/gone.png": no page or file at /gone.png' },
    ])
  })
  it("points at the line of invalid YAML", () => {
    const [problem] = problems('---\ntitle: Fine\ndescription: "open\n---\n')
    expect(problem).toMatchObject({ file: "a.mdx" })
    expect(problem!.line).toBeGreaterThanOrEqual(3)
    expect(problem!.message).toMatch(/isn't valid YAML/)
  })
  it("needs a real date on a blog post", () => {
    expect(problems("---\ntitle: Post\n---\n", "blog")[0]!.message).toMatch(/needs a `date`/)
    expect(problems("---\ndate: soon\n---\n", "blog")[0]).toMatchObject({ line: 2 })
    expect(problems("---\ndate: 2026-02-30x\n---\n", "blog")).toHaveLength(1)
    expect(problems("---\ndate: 2026-02-03\n---\n", "blog")).toEqual([])
  })
  it("leaves a thematic break alone", () => {
    const { page, problems } = createPage({
      path: "a",
      text: "Text\n\n---\n\nMore\n\n---\n",
      format: "mdx",
      file: "a.mdx",
    })
    expect(problems).toEqual([])
    expect(page.body).toContain("More")
  })
  it("reports broken MDX at its own line, below the frontmatter", () => {
    expect(problems("---\ntitle: A\n---\n\n<Open>\n")[0]).toMatchObject({ file: "a.mdx", line: 5 })
  })
})

describe("pages", () => {
  it("makes URLs from the folders, without groups and index", async () => {
    await write({
      "docs/index.mdx": "# Home page\n",
      "docs/guides/(basics)/install-it.mdx": "Text",
      "docs/guides/index.md": "---\ntitle: Guides\n---\n",
      "docs/_shared.mdx": "Not a page",
      "docs/notes.txt": "Not a page",
    })
    const { pages } = await load({}, { base: "/sdk" })
    expect(pages.map(({ url, title, id }) => [url, title, id])).toEqual([
      ["/sdk/guides/install-it", "Install it", "guides/(basics)/install-it"],
      ["/sdk/guides", "Guides", "guides/index"],
      ["/sdk", "Home page", "index"],
    ])
  })
  it("gives repeated headings different ids, and lists levels two and three", () => {
    const { page } = createPage({
      path: "a",
      text: "## Use `it`\n\n#### Deep\n\n### Use it\n",
      format: "mdx",
      file: "a.mdx",
    })
    expect(page.headings).toEqual([
      { id: "use-it", text: "Use it", level: 2 },
      { id: "use-it-1", text: "Use it", level: 3 },
    ])
    expect(page.ids).toEqual(["use-it", "deep", "use-it-1"])
  })
  it("lets a heading name its own id", () => {
    const { page } = createPage({
      path: "a",
      text: "## Log `in` [#login-01]\n\n## Array [0]\n",
      format: "mdx",
      file: "a.mdx",
    })
    expect(page.headings).toEqual([
      { id: "login-01", text: "Log in", level: 2 },
      { id: "array-0", text: "Array [0]", level: 2 },
    ])
  })
  it("lists headings as deep as the page asks, but none that a tab can hide", () => {
    const text = '## A\n\n<Tabs>\n<Tab title="One">\n\n### In a tab\n\n</Tab>\n</Tabs>\n\n#### Deep\n'
    const headings = (outline: string) => {
      const { page } = createPage({ path: "a", text: `---\n${outline}\n---\n${text}`, format: "mdx", file: "a.mdx" })
      expect(page.ids).toEqual(["a", "in-a-tab", "deep"])

      return page.headings.map((heading) => heading.id)
    }

    expect([headings(""), headings("outline: 4"), headings("outline: false")]).toEqual([["a"], ["a", "deep"], []])
  })
  it("puts a page at its slug", () => {
    const at = (path: string, slug: string, base?: string) =>
      createPage({ path, text: `---\nslug: ${slug}\n---\n`, format: "mdx", file: "a.mdx", base }).page.url
    expect(at("guides/(basics)/install", "setup")).toBe("/guides/setup")
    expect(at("guides/install", "/start/here", "/sdk")).toBe("/sdk/start/here")
    expect(at("guides/install", "/", "/sdk")).toBe("/sdk")
  })
  it("says when the content folder is missing", async () => {
    expect((await load()).problems).toEqual([{ file: "docs", message: "the content folder doesn't exist" }])
  })
  it("finds two files at one URL", async () => {
    await write({ "docs/a.mdx": "A", "docs/(group)/a.mdx": "A" })
    expect(checkDuplicates((await load()).pages)[0]!.message).toBe("/a is already taken by docs/(group)/a.mdx")
  })
})

describe("reading time", () => {
  it("counts words, with or without spaces between them", () => {
    const minutes = (text: string) => readingTime(parseMarkdown(text, "md"))
    expect([minutes("Short."), minutes("word ".repeat(1000)), minutes("今日は、".repeat(500))]).toEqual([
      1,
      5,
      expect.any(Number),
    ])
    expect(minutes("今日は、".repeat(500))).toBeGreaterThan(3)
  })
})

describe("navigation", () => {
  it("follows the folders, and _meta.ts where it says otherwise", async () => {
    await write({
      "docs/index.mdx": "---\ntitle: Introduction\n---\n",
      "docs/zebra.mdx": "",
      "docs/apple.mdx": "---\ntitle: Apple\nbadge: New\n---\n",
      "docs/guides/_meta.ts": "",
      "docs/guides/index.mdx": "---\ntitle: Learn\n---\n",
      "docs/guides/b.mdx": "",
      "docs/guides/a.mdx": "",
      "docs/single/index.mdx": "---\ntitle: Only page\n---\n",
    })
    const content = await load({
      "guides/_meta.ts": { title: "Learn", collapsed: true, order: ["b"], labels: { a: "The A" } },
    })
    const { nav, problems } = buildNav(content)
    expect(problems).toEqual([])
    expect(nav).toEqual([
      { title: "Introduction", url: "/" },
      { title: "Apple", url: "/apple", badge: "New" },
      {
        title: "Learn",
        collapsed: true,
        items: [
          { title: "Overview", url: "/guides" },
          { title: "B", url: "/guides/b" },
          { title: "The A", url: "/guides/a" },
        ],
      },
      { title: "Only page", url: "/single" },
      { title: "Zebra", url: "/zebra" },
    ])
    expect(flattenNav(nav).map((page) => page.url)).toEqual([
      "/",
      "/apple",
      "/guides",
      "/guides/b",
      "/guides/a",
      "/single",
      "/zebra",
    ])
    expect(findTrail(nav, "/guides/a")!.map((folder) => folder.title)).toEqual(["Learn"])
  })
  it("starts inside the only folder, and leaves out pages that lay themselves out", async () => {
    await write({
      "docs/index.mdx": "---\nlayout: page\n---\n",
      "docs/docs/_meta.ts": "",
      "docs/docs/b.mdx": "",
      "docs/docs/a.mdx": "",
    })
    const { nav, problems } = buildNav(await load({ "docs/_meta.ts": { order: ["b"] } }))
    expect(problems).toEqual([])
    expect(flattenNav(nav).map((item) => item.title)).toEqual(["B", "A"])
  })
  it("puts links, lines and headings where `order` has them", async () => {
    await write({ "docs/_meta.ts": "", "docs/index.mdx": "", "docs/a.mdx": "", "docs/b.mdx": "", "docs/c.mdx": "" })
    const order = ["b", "---", { title: "More" }, { title: "Status", href: "https://a.dev" }, "a"]
    const { nav, problems } = buildNav(await load({ "_meta.ts": { order } }))
    expect(problems).toEqual([])
    expect(nav.map((item) => ("divider" in item ? `- ${item.divider}` : item.title))).toEqual([
      "Home",
      "B",
      "- ",
      "- More",
      "Status",
      "A",
      "C",
    ])
    expect(flattenNav(nav).map((page) => page.url)).toEqual(["/", "/b", "/a", "/c"])
    const wrong = await load({ "_meta.ts": { order: [{ href: "/a" }] } as unknown as Meta })
    expect(wrong.problems[0]!.message).toMatch(/`order` must be a list of/)
  })
  it("leaves out drafts and their problems, and pages that don't want to be there", async () => {
    await write({
      "docs/_meta.ts": "",
      "docs/a.mdx": "",
      "docs/new.mdx": "---\ndraft: true\n---\n\n<Unclosed>\n",
      "docs/b.mdx": "---\nunlisted: true\n---\n",
      "docs/c.mdx": "---\nsidebar: false\n---\n",
    })
    const metas = { "_meta.ts": { order: ["new", "a", "b", "c"] } }
    const content = await load(metas)
    expect(content.problems).toEqual([])
    expect(content.pages.map((page) => page.url)).toEqual(["/a", "/b", "/c"])
    expect(buildNav(content)).toEqual({ nav: [{ title: "A", url: "/a" }], problems: [] })
    const writing = await load(metas, { drafts: true })
    expect(writing.problems).toHaveLength(1)
    expect(buildNav(writing).nav.map((item) => "title" in item && item.title)).toEqual(["New", "A"])
  })
  it("checks the labels, and that a folder has one `_meta` file", async () => {
    await write({ "docs/a.mdx": "", "docs/_meta.js": "", "docs/_meta.ts": "" })
    const problems = async (metas: Record<string, unknown>) =>
      (await load(metas as Record<string, Meta>)).problems.map(({ file, message }) => `${file} - ${message}`)
    const twice = "docs/_meta.ts - this folder already has _meta.js, so remove one of them"
    expect(await problems({ "_meta.js": { labels: { a: "The A" } } })).toEqual([twice])

    for (const labels of [["a"], { a: 1 }])
      expect(await problems({ "_meta.js": { labels } })).toEqual(
        expect.arrayContaining([expect.stringMatching(/^docs\/_meta\.js - `labels` must be an object/)])
      )
  })
  it("reports names that don't exist and fields it doesn't know", async () => {
    await write({ "docs/a.mdx": "", "docs/_meta.ts": "", "docs/b/_meta.ts": "", "docs/b/c.mdx": "" })
    const content = await load({ "_meta.ts": { order: ["gone"] }, "b/_meta.ts": { pages: [] } as Meta })
    expect(content.problems).toEqual([
      { file: "docs/b/_meta.ts", message: "`pages` isn't a field. Use title, collapsed, order or labels" },
    ])
    expect(buildNav(content).problems).toEqual([
      { file: "docs/_meta.ts", message: `"gone" isn't a page or folder in the content folder` },
    ])
  })
})

it("tells a name that starts with two dots from the folder above", () => {
  expect(["/a/..b", "/a/..b/c", "/a/b", "/a", "/b", "/ab"].map((file) => isInside("/a", file))).toEqual([
    true,
    true,
    true,
    false,
    false,
    false,
  ])
})

describe("links", () => {
  const site = async (text: string) => {
    await write({ "docs/guides/(basics)/one.mdx": text, "docs/guides/two.mdx": "## Part\n", "docs/api/index.mdx": "" })

    return {
      pages: (await load()).pages,
      redirects: { "/old": "/guides/two" },
      isFile: (url: string) => url === "/logo.svg",
    }
  }

  it("accepts every way to write a good link", async () => {
    const targets = await site(
      '## Here\n\n[a](../two.mdx) [b](../two#part) [c](/guides/two/) [d](#here) [e](/old) [f](https://x.dev/y) [g](mailto:a@b.c) [h](../../api) ![i](/logo.svg)\n\n<a href="/api">j</a>\n'
    )
    expect(checkLinks(targets)).toEqual([])
    const resolve = createLinkResolver(targets)
    const from = targets.pages.find((page) => page.url === "/guides/one")!
    expect(resolve(from, "../two#part").url).toBe("/guides/two#part")
    expect(resolve(from, "/old?x=1#part").url).toBe("/guides/two?x=1#part")
  })
  it("gives the file and line of each bad one", async () => {
    const targets = await site(
      '---\ntitle: One\n---\n\n[a](./gone.mdx)\n\n[b](/guides/two#nope)\n\n[c](#missing)\n\n<Card href="/nowhere" />\n'
    )
    expect(checkLinks(targets).map(({ line, message }) => [line, message])).toEqual([
      [5, 'broken link "./gone.mdx": no page or file at ./gone.mdx'],
      [7, 'broken link "/guides/two#nope": no heading "#nope" on /guides/two'],
      [9, 'broken link "#missing": no heading "#missing" on this page'],
      [11, 'broken link "/nowhere": no page or file at /nowhere'],
    ])
  })
  it("reads the raw HTML of plain Markdown, and nothing in its comments and code", async () => {
    await write({
      "docs/a.md":
        '## The <kbd>X</kbd> key\n\n<a name="old"></a> [a](#old) [b](#the-x-key) <a href="./b.mdx#part">c</a> `<a href="/code">`\n\n<!-- <a href="/comment"> -->\n\n<p title="href=/title">\n  <img alt="" src=\'/gone.png\'>\n</p>\n',
      "docs/b.mdx": '## Part\n\n[a](./a.md#old) <a href="./a.md">b</a>\n',
    })
    const { pages } = await load()
    expect(pages[0]!.headings).toEqual([{ id: "the-x-key", text: "The X key", level: 2 }])
    expect(checkLinks({ pages }).map(({ file, line, message }) => [file, line, message])).toEqual([
      ["docs/a.md", 8, 'broken link "/gone.png": no page or file at /gone.png'],
    ])
  })
})

describe("git dates", () => {
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args],
      {
        cwd: root,
        env: {
          ...process.env,
          GIT_COMMITTER_DATE: args.includes("second") ? "2026-02-02T00:00:00Z" : "2026-01-01T00:00:00Z",
        },
      }
    )
  it("uses the last commit that touched each file", async () => {
    await write({ "docs/a.mdx": "1", "docs/é.mdx": "1", "other.txt": "1" })
    git("init", "-q")
    git("add", ".")
    git("commit", "-qm", "first")
    await write({ "docs/a.mdx": "2" })
    git("commit", "-qam", "second")
    const dates = await lastUpdated(path.join(root, "docs"))
    expect([...dates.keys()].sort()).toEqual(["a.mdx", "é.mdx"])
    expect(Date.parse(dates.get("a.mdx")!)).toBe(Date.parse("2026-02-02T00:00:00Z"))
    expect(Date.parse(dates.get("é.mdx")!)).toBe(Date.parse("2026-01-01T00:00:00Z"))
  })
  it("is empty outside git", async () => {
    expect(await lastUpdated(root)).toEqual(new Map())
  })
})
