import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { createPage, writeMarkdown } from "@docpine/core"
import { codeColors, findSizedImages, sizedImage } from "@docpine/mdx"
import remarkMath from "remark-math"
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { project } from "./fixture.ts"

const formula = "Half is $\\frac{a+b}{2x}$.\n\n$$\n\\sum_{i} x_i\n$$\n"

describe("math", () => {
  it("is MathML on the page and stays as written in the Markdown copy", async () => {
    const { compile, compiler, page } = await project({}, { math: true })
    const code = await compile(formula)
    expect(code).toContain("<mfrac>")
    expect(code).toContain('display=\\"block\\"')
    const { value } = await compiler.markdown(page(formula))
    expect(writeMarkdown(value, compiler.pluginsOf({ source: "a" }))).toBe(formula)
  })
  it("points at the line of a formula it can't read", async () => {
    const { problems } = await project({}, { math: true })
    expect(await problems("Text\n\n$\\frac{a}$\n")).toEqual([[3, expect.stringMatching(/^can't read the math: /)]])
  })
  it("leaves dollar signs alone when it's off, and in pages that Docpine writes", async () => {
    const prices = "From $5 to $6.\n"
    expect(await (await project()).compile(prices)).toContain("From $5 to $6.")
    const { compiler, page } = await project({}, { math: true })
    const generated = { ...page(prices), source: undefined }
    expect((await compiler.compile(generated)).value).toContain("From $5 to $6.")
  })
  it("can come from the author's own plugin", async () => {
    const { compiler, compile, page } = await project({}, { remarkPlugins: [remarkMath] })
    // Reading a page for its headings and links takes the plugin too, or the braces are an error.
    const read = (plugins: [typeof remarkMath] | []) =>
      createPage({ path: "a", text: formula, format: "mdx", file: "a.mdx", plugins }).problems
    expect(read([])[0]!.message).toMatch(/Could not parse expression/)
    expect(read([remarkMath])).toEqual([])
    expect(await compile(formula)).toContain("\\\\frac{a+b}{2x}")
    const { value } = await compiler.markdown(page(formula))
    expect(writeMarkdown(value, compiler.pluginsOf({}))).toBe(formula)
  })
})

describe("GitHub alerts", () => {
  it("become callouts, on the page and in the Markdown copy", async () => {
    const { compile, compiler, page } = await project()
    const text = "> [!CAUTION]\n> Hot.\n\n- > [!tip]\n  >\n  > - Blow on it.\n"
    const code = await compile(text)
    expect(code).toContain('type: "danger"')
    expect(code).toContain('type: "tip"')
    expect(code).not.toContain("[!")
    expect(writeMarkdown((await compiler.markdown(page(text))).value)).toContain("> **Caution**\n>\n> Hot.")
  })
  it("stay quotes when the marker isn't on a line of its own, or isn't one", async () => {
    const { compile } = await project()

    for (const text of ["> [!NOTE] Hi\n", "> [!NOTE] **Hi**\n", "> [!NOPE]\n> Hi\n"])
      expect(await compile(text), text).not.toContain("ui/Callout")
  })
})

describe("tabs", () => {
  const text =
    '<Tabs sync="os">\n<Tab title="Mac">\n\nUse **brew**.\n\n```sh\nbrew\n```\n\n</Tab>\n<Tab title="Linux">\n\nUse apt.\n\n</Tab>\n</Tabs>\n'
  it("hold any content, and are titled sections in the Markdown copy", async () => {
    const { compile, compiler, page } = await project()
    const code = await compile(text)
    expect(code).toMatch(/labels: \["Mac", "Linux"\]/)
    expect(code).toContain('from "ui/CodeBlock"')
    expect(writeMarkdown((await compiler.markdown(page(text))).value)).toBe(
      "**Mac**\n\nUse **brew**.\n\n```sh\nbrew\n```\n\n**Linux**\n\nUse apt.\n"
    )
  })
  it("say what's wrong", async () => {
    const { problems } = await project()
    expect(await problems("<Tabs>\n<Tab>\n\nHi\n\n</Tab>\n</Tabs>\n")).toEqual([
      [1, "<Tab> needs a `title` written as text"],
    ])
    expect(await problems("<Tabs>\n\nHi\n\n</Tabs>\n")).toEqual([[1, "<Tabs> can hold only <Tab>"]])
  })
  it("give way to the page's or the site's own", async () => {
    const own = 'import { Tabs, Tab } from "./tabs"\n\n<Tabs>\n<Tab value="a">A</Tab>\n</Tabs>\n'
    const { compile } = await project()
    expect(await compile(own)).not.toContain("ui/CodeTabs")
    const site = await project({}, { components: () => new Map([["Tabs", "mine/Tabs"]]) })
    expect(await site.compile("<Tabs>Hi</Tabs>\n")).toContain('from "mine/Tabs"')
  })
})

describe("diagrams", () => {
  it("are drawn once and stay as code in the Markdown copy", async () => {
    const { compile, compiler, page } = await project()
    const text = '```mermaid title="Flow"\nflowchart LR\n  A --> B\n```\n'
    const code = await compile(text)
    expect(code).toContain("<svg")
    // Every color can follow the theme.
    expect(code).not.toMatch(/(fill|stroke)=\\"#/)
    expect(code).toContain('title: "Flow"')
    expect(await compile(text)).toBe(code)
    expect(writeMarkdown((await compiler.markdown(page(text))).value)).toContain("A --> B")
  })
  it("point at the line of a mistake", async () => {
    const { problems } = await project()
    expect(await problems("Text\n\n```mermaid\nflowchart LR\n  A[Start --> B\n```\n")).toEqual([
      [5, "can't draw the diagram: there's a mistake here:\n  A[Start --> B\n---------------^"],
    ])
    expect(await problems("```mermaid\nnope\n```\n")).toEqual([
      [1, "can't draw the diagram: No diagram type detected for the given text."],
    ])
  })
})

describe("images", () => {
  const make = async () => {
    const site = await project()
    await mkdir(path.join(site.root, "public"))
    const image = (width: number) => sharp({ create: { width, height: 400, channels: 3, background: "red" } }).png()
    await image(1000).toFile(path.join(site.root, "public/it's, big.png"))
    await image(100).toFile(path.join(site.root, "public/small.png"))
    await writeFile(path.join(site.root, "secret.png"), "secret")

    return site
  }

  it("get a size, smaller copies and a larger view when they need one", async () => {
    const { compile, root } = await make()
    const code = await compile("![Big](</it's, big.png>)\n")
    expect(code).toContain("width: 1000")
    expect(code).toContain("zoom: true")
    const copies = findSizedImages(code)
    expect(copies).toEqual([640, 960, 1000].map((width) => `/assets/images/it%27s%2C%20big.png/${width}.webp`))
    const { width, format } = await sharp(await sizedImage(root, copies[0]!)).metadata()
    expect([width, format]).toEqual([640, "webp"])
    expect(await compile("![Small](/small.png)\n")).not.toContain("zoom")
    expect(await compile("[![Big](</it's, big.png>)](/x)\n")).not.toContain("zoom")
  })
  it("from elsewhere are left as they are", async () => {
    const { compile } = await make()
    const code = await compile("![Badge](https://a.dev/badge.svg)\n")
    expect(code).toContain('src: "https://a.dev/badge.svg"')
    expect(code).not.toContain("srcSet")
  })
  it("are only ever read from the public folder", async () => {
    const { root } = await make()

    for (const name of ["..%2fsecret.png", "../secret.png", "%2e%2e/secret.png", "gone.png", "%zz.png"])
      expect(await sizedImage(root, `/assets/images/${name}/640.webp`), name).toBeUndefined()

    expect(await sizedImage(root, "/x/assets/images/small.png/640.webp")).toBeUndefined()
  })
  it("are only made from a picture, at a size a picture can have", async () => {
    const { root } = await make()
    await writeFile(path.join(root, "public/robots.txt"), "User-agent: *\n")

    for (const name of ["small.png/0", "small.png/00", "robots.txt/640"])
      expect(await sizedImage(root, `/assets/images/${name}.webp`), name).toBeUndefined()
  })
})

describe("code", () => {
  it("takes line numbers, focus and levels", async () => {
    const { compile } = await project()
    const code = await compile(
      "```ts lineNumbers=5 {1}\na() // [!code focus]\nb() // [!code error]\nc() // [!code warning]\n```\n"
    )

    for (const part of ["line-numbers", "--line-start:4", "has-focused", "highlighted error", "highlighted warning"])
      expect(code).toContain(part)

    expect(code).not.toContain("[!code")
    expect(await compile("```ts\na()\n```\n")).not.toContain("line-numbers")
  })
  it("uses the site's themes, and has their colors for the editor", async () => {
    const plain = await (await project()).compile("```ts\nconst a = 1\n```\n")
    const themed = await (await project({}, { codeTheme: { dark: "nord" } })).compile("```ts\nconst a = 1\n```\n")
    expect(themed).not.toBe(plain)
    expect(await codeColors({ dark: "nord" })).toMatchObject({
      keyword: "light-dark(#CF222E, #81A1C1)",
      comment: "light-dark(#59636E, #616E88)",
      tag: "light-dark(#0550AE, #81A1C1)",
    })
  })
})
