import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { changelogText, deeper } from "../dist/changelog.js"
import { missingUrls } from "../dist/commands/build.js"
import { addComponent, ejected } from "../dist/commands/eject.js"
import { componentModule, fileName } from "../dist/components.js"
import { resolveConfig, type Config, type Plugin } from "../dist/config.js"
import { siteFiles } from "../dist/files.js"
import { followSystem } from "../dist/plugin.js"
import { loadSite, pageContext, publicPage, type Site } from "../dist/site.js"

afterEach(() => vi.unstubAllGlobals())

const resolve = (config: Partial<Config> & Record<string, unknown>) =>
  resolveConfig({ title: "A", ...config }, import.meta.dirname, "docpine.config.ts")
const errors = (config: Parameters<typeof resolve>[0]) => {
  try {
    resolve(config)

    return ""
  } catch (error) {
    return (error as Error).message
  }
}

describe("config", () => {
  it("needs only a title", () => {
    expect(resolve({})).toMatchObject({
      title: "A",
      origin: "",
      base: "",
      redirects: {},
      links: [],
      components: {},
      alias: {},
      projects: [{ name: "default", title: "A", content: "./docs", path: "", api: [] }],
      previews: [path.join(import.meta.dirname, "previews")],
    })
    expect(errors({ title: "" })).toBe("docpine.config.ts - `title` is required")
  })
  it("takes the base path from the site's address", () => {
    expect(resolve({ site: "https://a.dev/" })).toMatchObject({ origin: "https://a.dev", base: "" })
    expect(resolve({ site: "https://a.dev/x/docs/" })).toMatchObject({ origin: "https://a.dev", base: "/x/docs" })
    expect(errors({ site: "a.dev" })).toMatch(/must be a full address/)
  })
  it("takes a share image from public/ or a full address", () => {
    expect(resolve({ image: "https://cdn.a.dev/share.png" }).image).toBe("https://cdn.a.dev/share.png")
    expect(errors({ image: "./share.png" })).toMatch(/`image` must be a file in public\//)
  })
  it("puts projects at their name, or where they say", () => {
    const { projects } = resolve({
      projects: [
        { name: "sdk", content: "./sdk", path: "/" },
        { name: "cli", title: "CLI", content: "./cli" },
      ],
    })
    expect(projects.map(({ name, title, path }) => [name, title, path])).toEqual([
      ["sdk", "sdk", ""],
      ["cli", "CLI", "/cli"],
    ])
  })
  it("puts API pages at the same place however the path is written", () => {
    const at = (path: string) => resolve({ api: { entry: "./config.test.ts", path } }).projects[0]!.api[0]!.path
    expect([at("/api"), at("reference/api/"), at("/")]).toEqual(["api", "reference/api", ""])
  })
  it("takes redirects with or without a slash at the end, inside the site", () => {
    expect(resolve({ redirects: { "/old/": "/new/", "/a": "/b/?c#d", "/": "/x", "/y": "/" } }).redirects).toEqual({
      "/old": "/new",
      "/a": "/b?c#d",
      "/": "/x",
      "/y": "/",
    })

    for (const [from, to] of [
      ["/../outside", "/a"],
      ["/a/./b", "/a"],
      ["/a", "//evil.example"],
      ["/a", "https:evil"],
    ])
      expect(errors({ redirects: { [from!]: to! } }), `${from} ${to}`).toContain(`the redirect "${from}"`)
  })
  it("takes plugins that were called", () => {
    const plugin = { name: "a", setup: () => {} }
    expect(resolve({}).plugins).toEqual([])
    expect(resolve({ plugins: [plugin] }).plugins).toEqual([plugin])

    for (const plugins of [plugin, [() => plugin], [undefined], [{ name: "a" }]])
      expect(errors({ plugins: plugins as [] })).toMatch(/`plugins` must be a list of objects/)
  })
  it("reports every mistake at once, by option", () => {
    const text = errors({
      tilte: "x",
      theme: "./gone.css",
      image: "/gone.png",
      components: { card: "./config.test.ts" },
      redirects: { old: "/new" },
      changelog: { github: "nope" },
      content: "./a",
      projects: [{ name: "a b", content: "" }],
    })

    for (const part of [
      "`tilte` isn't an option",
      '`theme` points at "./gone.css"',
      '`image` points at "./public/gone.png"',
      "`components.card` must start with a capital",
      'the redirect "old"',
      "`changelog.github`",
      "inside each of `projects`",
      "letters, numbers and dashes",
      "needs a `content` folder",
    ])
      expect(text).toContain(part)
  })
})

describe("the theme", () => {
  it("applies .dark tokens for a dark system too", () => {
    const css = followSystem(":root {\n  --a: 1;\n}\n.dark {\n  --a: 2;\n}\n.dark .x { color: red }\n")
    expect(css).toContain("@media (prefers-color-scheme: dark) {\n:root:not(.light) {\n  --a: 2;\n}\n}")
    expect(css.match(/prefers-color-scheme/g)).toHaveLength(1)
  })
})

describe("the changelog", () => {
  it("follows code blocks the way Markdown does", async () => {
    // Inside a block, a fence with a language after it is part of the code.
    const nested = "````md\n```sh\n# one\n```\n````\n```md\n```js\n# two\n```\n# Three"
    expect(deeper(nested)).toBe(nested.replace("# Three", "### Three"))
    const root = await mkdtemp(path.join(tmpdir(), "docpine-log-"))
    await writeFile(path.join(root, "a.md"), "## 1.0.0\n\n```sh\n# keep this\nrun\n```\n")
    expect(await changelogText(["a.md"], root)).toContain("# keep this")
    await writeFile(path.join(root, "b.md"), "<!-- made by a tool -->\n\n# @acme/b\n\n## 1.0.0\n")
    expect(await changelogText(["b.md"], root)).not.toContain("@acme/b")
    expect(await changelogText(["a.md", "b.md"], root)).toMatch(/## @acme\/b\n+### 1\.0\.0/)
  })
  it("reads a release that has no date", async () => {
    const release = { tag_name: "v2", name: null, body: "Second", published_at: null, draft: false }
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([release])))
    expect(await changelogText({ github: "acme/undated" }, "")).toContain("## v2\n\nSecond")
  })
  it("moves headings below their version, except in code", () => {
    expect(deeper("# A\n## B\n### C\n```sh\n# comment\n```\n#hash")).toBe(
      "### A\n### B\n#### C\n```sh\n# comment\n```\n#hash"
    )
  })
  it("joins several packages under their names", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-log-"))
    await writeFile(path.join(root, "a.md"), "# @acme/a\n\n## 1.0.0\n\n- First\n")
    await writeFile(path.join(root, "b.md"), "# @acme/b\n\n## 2.0.0\n\n- Second\n")
    const text = await changelogText(["a.md", "b.md"], root)
    expect(text).toContain("## @acme/a\n\n### 1.0.0\n\n- First")
    expect(text).toContain("## @acme/b\n\n### 2.0.0\n\n- Second")
  })
  it("asks GitHub for the releases once, and again only after a failure", async () => {
    const release = { tag_name: "v1", name: null, body: "First", published_at: "2026-03-14T00:00:00Z", draft: false }
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 403 }))
      .mockImplementation(() => Promise.resolve(Response.json([release])))
    vi.stubGlobal("fetch", fetch)
    const read = () => changelogText({ github: "acme/sdk" }, "")
    await expect(read()).rejects.toThrow("GitHub answered 403. Set GITHUB_TOKEN")
    expect(await read()).toContain("## v1\n\n*2026-03-14*\n\nFirst")
    expect(await read()).toContain("## v1")
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe("header links", () => {
  it("are checked like links in pages", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-links-"))
    await mkdir(path.join(root, "docs"))
    await writeFile(path.join(root, "docs/index.mdx"), "## Part\n")
    const problems = async (...hrefs: string[]) => {
      const links = hrefs.map((href) => ({ title: "A", href }))
      const config = resolveConfig({ title: "A", links, redirects: { "/old": "/" } }, root, "docpine.config.ts")

      return (await loadSite(config)).problems.map(({ file, message }) => `${file} - ${message}`)
    }

    expect(await problems("/", "/#part", "/old", "/llms.txt", "https://x.dev", "mailto:a@b.c", "#content")).toEqual([])
    // This site has no blog, so it has no feed.
    expect(await problems("/blog/rss.xml")).toHaveLength(1)
    expect(await problems("/gone", "/#gone", "guides")).toEqual([
      'docpine.config.ts - broken header link "/gone": no page or file at /gone',
      'docpine.config.ts - broken header link "/#gone": no heading "#gone" on /',
      'docpine.config.ts - broken header link "guides": it must start with "/" or be a full address',
    ])
  })
})

describe("links to files", () => {
  const site = async (config: Partial<Config>, ...links: string[]) => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-files-"))

    for (const [name, text] of Object.entries({
      "secret.txt": "",
      "public/images/a.png": "",
      "public/demo/index.html": "",
      "docs/index.mdx": links.map((link) => `<a href="${link}">a</a>\n`).join("\n"),
    })) {
      await mkdir(path.dirname(path.join(root, name)), { recursive: true })
      await writeFile(path.join(root, name), text)
    }

    return (await loadSite(resolveConfig({ title: "A", ...config }, root, "docpine.config.ts"))).problems.length
  }

  it("lead to something a host would serve", async () => {
    expect(await site({}, "/images/a.png", "/demo/", "/demo")).toBe(0)

    for (const link of ["/../secret.txt", "/%2e%2e/secret.txt", "/images", "/images/", "/images/a.png/b", "/a%00"])
      expect(await site({}, link), link).toBe(1)
  })
  it("lead to a sitemap only when the site has one", async () => {
    expect(await site({ site: "https://a.dev" }, "/sitemap.xml")).toBe(0)
    expect(await site({}, "/sitemap.xml")).toBe(1)
  })
})

describe("the banner and code themes", () => {
  it("are checked", () => {
    expect(resolve({ banner: "News" }).banner).toEqual({ text: "News" })
    expect(errors({ banner: { text: " " } })).toMatch(/`banner` needs a text/)
    expect(errors({ codeTheme: { light: "vitesse-light", dark: "nord" } })).toBe("")
    expect(errors({ codeTheme: { dark: "gone" } })).toMatch(/`codeTheme.dark` is "gone", which isn't a Shiki theme/)
    expect(errors({ codeTheme: { dim: "nord" } as object })).toMatch(/`codeTheme.dim` isn't an option/)
  })
})

describe("the blog and the sidebar", () => {
  const load = async (files: Record<string, string>, config: Partial<Config> = {}, drafts?: boolean) => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-site-"))

    for (const [name, text] of Object.entries({ "docs/index.mdx": "Hi\n", ...files })) {
      await mkdir(path.dirname(path.join(root, name)), { recursive: true })
      await writeFile(path.join(root, name), text)
    }

    return loadSite(resolveConfig({ title: "A", ...config }, root, path.join(root, "docpine.config.ts")), undefined, {
      drafts,
    })
  }

  const post = (day: number, more = "") => `---\ndate: 2026-01-${String(day).padStart(2, "0")}\n${more}\n---\n`

  it("lists ten posts on a page, for the blog and each tag", async () => {
    const files = Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [
        `blog/p${index + 1}.mdx`,
        post(index + 1, "tags: [Big News, big news]"),
      ])
    )
    const site = await load(
      { ...files, "blog/none.mdx": post(30, "unlisted: true\ntags: [Big News, Lonely]") },
      { blog: "./blog" }
    )
    expect(site.problems).toEqual([])
    expect([...site.lists].map(([url, list]) => [url, list.page.title, list.posts.length])).toEqual([
      ["/blog", "Blog", 10],
      ["/blog/page/2", "Blog, page 2", 10],
      ["/blog/page/3", "Blog, page 3", 1],
      ["/blog/tags/big-news", "Posts about Big News", 10],
      ["/blog/tags/big-news/page/2", "Posts about Big News, page 2", 10],
      ["/blog/tags/big-news/page/3", "Posts about Big News, page 3", 1],
    ])
    const at = (url: string) => site.pages.find((page) => page.url === url)!
    expect(pageContext(site, at("/blog/page/2"))).toMatchObject({
      previous: { url: "/blog" },
      next: { url: "/blog/page/3" },
    })
    // A tag that only an unlisted post has gets no page, so nothing links to it.
    expect(at("/blog/none").tags).toEqual([{ name: "Big News", url: "/blog/tags/big-news" }])
    expect(pageContext(site, at("/blog/p21"))).toMatchObject({ previous: undefined, next: { url: "/blog/p20" } })
  })
  it("reports a wrong value instead of failing on it", async () => {
    const site = await load({ "blog/a.mdx": post(1, "tags: release") }, { blog: "./blog" })
    expect(site.problems).toEqual([
      { file: "blog/a.mdx", line: 3, column: 1, message: "frontmatter `tags` must be a list of text" },
    ])
  })
  it("puts a post without a date last, and leaves the date out of the feed", async () => {
    const site = await load(
      { "blog/new.mdx": "Soon\n", "blog/a.mdx": post(1), "blog/b.mdx": post(2) },
      { blog: "./blog", site: "https://a.dev" }
    )
    expect(site.lists.get("/blog")!.posts).toEqual(["/blog/b", "/blog/a", "/blog/new"])
    const feed = await siteFiles(site).get("/blog/rss.xml")!()
    expect(feed.match(/<item>/g)).toHaveLength(3)
    expect(feed.match(/<pubDate>/g)).toHaveLength(2)
    expect(feed).not.toContain("Invalid Date")
  })
  it("says when there is no page to open the site on", async () => {
    const only = "---\nsidebar: false\n---\n"
    const problems = async (config: Partial<Config>, files = {}) =>
      (await load({ "none/a.mdx": only, ...files }, config)).problems.map(({ file, message }) => `${file} - ${message}`)
    expect(await problems({ content: "./none" })).toEqual([
      "./none - there is no page for the site to open on. Add index.md or index.mdx",
    ])
    expect(await problems({ content: "./gone" })).toEqual(["./gone - the content folder doesn't exist"])
  })
  it("puts API pages in the project's own folder too", async () => {
    const site = await load(
      { "src/index.ts": "/** One. */\nexport const a = 1\nexport const b = 2\n" },
      { api: { entry: "./src/index.ts", path: "/api/" } }
    )
    expect(site.problems).toEqual([])
    expect(site.pages.map((page) => page.url).sort()).toEqual(["/", "/api", "/api/a", "/api/b"])
    expect(site.pages.find((page) => page.url === "/api")!.links.map((link) => link.href)).toEqual(["/api/a", "/api/b"])
    // The top of a project has its own pages too, such as a site that is only a reference.
    const top = await load(
      { "src/index.ts": "export const a = 1\n" },
      { content: "./none", api: { entry: "./src/index.ts", path: "/" } }
    )
    expect(top.pages.map((page) => [page.url, page.links.map((link) => link.href)])).toEqual([
      ["/", ["/a"]],
      ["/a", []],
    ])
  })
  it("has a page to show before there are posts", async () => {
    const site = await load({ "blog/new.mdx": post(1, "draft: true") }, { blog: "./blog" })
    expect(site.pages.map((page) => page.url)).toEqual(["/", "/blog"])
    expect((await load({ "blog/new.mdx": post(1, "draft: true") }, { blog: "./blog" }, true)).pages).toHaveLength(3)
  })
  it("checks the links of `_meta.ts` and the banner", async () => {
    const meta = 'export default { order: [{ title: "A", href: "/gone" }, { title: "B", href: "/" }] }\n'
    const site = await load({ "docs/_meta.ts": meta }, { banner: { text: "New", href: "/gone" } })
    expect(site.problems).toEqual([
      { file: "docs/_meta.ts", message: 'broken link "/gone": no page or file at /gone' },
      { file: "docpine.config.ts", message: 'broken banner link "/gone": no page or file at /gone' },
    ])
  })
})

describe("plugins", () => {
  const load = async (plugins: Plugin[], text = "Hi\n", files: Record<string, string> = {}) => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-plugins-"))
    await mkdir(path.join(root, "docs"))

    for (const [name, content] of Object.entries({ "docs/index.mdx": text, ...files }))
      await writeFile(path.join(root, name), content)

    return loadSite(resolveConfig({ title: "A", plugins }, root, path.join(root, "docpine.config.ts")))
  }

  it("change pages and add files that pages can link to", async () => {
    const site = await load(
      [
        {
          name: "a",
          async setup({ site, pages }) {
            for (const page of pages) page.frontmatter.image = "/a.png"

            return {
              files: {
                "/a.png": () => new Uint8Array([1]),
                "/a.txt": async () => site.title,
                "/copy.txt": ({ markdown }) => markdown(pages[0]!),
              },
            }
          },
        },
        { name: "b", setup: ({ pages }) => void expect(pages[0]!.frontmatter.image).toBe("/a.png") },
      ],
      "[a](/a.txt)\n"
    )
    expect(site.problems).toEqual([])
    expect(publicPage(site.pages[0]!).frontmatter).toEqual({ image: "/a.png" })
    expect(await site.files.get("/a.png")!()).toEqual(new Uint8Array([1]))
    expect(await site.files.get("/a.txt")!()).toBe("A")
    expect(await site.files.get("/copy.txt")!()).toBe(await siteFiles(site).get("/index.md")!())
  })
  it("run before the sidebar, search and other lists of pages are made", async () => {
    const files = { "docs/hidden.mdx": "Secret\n", "docs/_meta.ts": 'export default { order: ["hidden"] }\n' }
    const setup: Plugin["setup"] = ({ pages }) => {
      for (const page of pages)
        if (page.url === "/hidden") page.frontmatter.unlisted = true
        else page.title = "New"
    }

    const site = await load([{ name: "a", setup }], "Hi\n", files)
    expect(site.problems).toEqual([])
    expect(site.navs.default).toEqual([{ title: "New", url: "/" }])
    const text = await siteFiles(site).get("/llms.txt")!()
    expect(text).toContain("[New]")
    expect(text).not.toContain("hidden")
  })
  it("are named in the problems they cause", async () => {
    const boom = () => {
      throw new Error("boom")
    }

    const site = await load([
      { name: "a", setup: () => ({ files: { "/a": boom, b: boom, "/llms.txt": boom, "/index.md": boom } }) },
      { name: "b", setup: () => ({ files: { "/a": boom } }) },
      { name: "c", setup: boom },
      { name: "d", setup: () => Promise.reject(new Error("later")) },
    ])
    expect(site.problems.map(({ message }) => message)).toEqual([
      'the plugin "a" adds the file "b", which must start with "/"',
      'the plugin "a" adds the file "/llms.txt", which is there already',
      'the plugin "a" adds the file "/index.md", which is there already',
      'the plugin "b" adds the file "/a", which is there already',
      'the plugin "c" failed: boom',
      'the plugin "d" failed: later',
    ])
    await expect(site.files.get("/a")!()).rejects.toThrow(`the plugin "a" couldn't make /a: boom`)
  })
})

describe("components", () => {
  it("exports an override by default or by name", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-ui-"))
    await writeFile(path.join(root, "a.tsx"), "export function Card() {}\n")
    await writeFile(path.join(root, "b.tsx"), "function X() {}\nexport default X\n")
    expect(await componentModule("Card", { Card: path.join(root, "a.tsx") })).toContain("export { Card as default }")
    expect(await componentModule("Card", { Card: path.join(root, "b.tsx") })).toContain("export { default }")
    await writeFile(
      path.join(root, "c.tsx"),
      '// Not an export default\nexport const help = "import { x as default }"\nexport function Card() {}\n'
    )
    await writeFile(path.join(root, "d.tsx"), "function X() {}\nexport { X as default }\n")
    expect(await componentModule("Card", { Card: path.join(root, "c.tsx") })).toContain("export { Card as default }")
    expect(await componentModule("Card", { Card: path.join(root, "d.tsx") })).toContain("export { default }")
    expect(await componentModule("Card", {})).toMatch(/export \{ Card as default \} from ".*\/card\.js"/)
    expect(fileName("OnThisPage")).toBe("on-this-page")
  })
  it("gets its types from `@docpine/kit` when it's ejected", () => {
    expect(
      ejected('import type {\n  Heading,\n  Page,\n} from "@docpine/core"\nimport { Icon } from "./icons.js"\n')
    ).toBe('import type {\n  Heading,\n  Page,\n} from "@docpine/kit"\nimport { Icon } from "@docpine/ui/icons"\n')
  })
  it("is added to the config wherever it can go", () => {
    const line = 'Card: "./components/card.tsx"'
    expect(addComponent('export default defineConfig({\n  title: "A",\n})\n', line)).toBe(
      `export default defineConfig({\n  title: "A",\n  components: { ${line} },\n})\n`
    )
    expect(addComponent('export default defineConfig({\n  components: { Logo: "./l.tsx" },\n})\n', line)).toContain(
      `components: { ${line}, Logo: "./l.tsx" }`
    )
    expect(
      addComponent('export default defineConfig({\n  components: {\n    Logo: "./l.tsx",\n  },\n})\n', line)
    ).toContain(`components: {\n    ${line},\n    Logo`)
    expect(addComponent("export default config\n", line)).toBeUndefined()
  })
})

describe("pages that disappear", () => {
  it("are found in the live site's sitemap", async () => {
    const server = createServer((_request, response) =>
      response.end(
        `<urlset>${["", "/a", "/gone/", "/moved", "/%C3%A9"].map((url) => `<url><loc>${origin}/docs${url}</loc></url>`).join("")}<url><loc>https://other.dev/x</loc></url></urlset>`
      )
    )
    await new Promise<void>((resolve) => server.listen(0, resolve))
    const origin = `http://localhost:${(server.address() as AddressInfo).port}`
    const site = {
      info: { origin, base: "/docs" },
      pages: [{ url: "/" }, { url: "/a" }],
      redirects: { "/moved": "/a" },
    } as unknown as Site
    expect(await missingUrls(site)).toEqual(["/gone", "/é"])
    server.close()
    expect(await missingUrls(site)).toEqual([])
  })
})
