import {
  createPage,
  createSearch,
  markdownToMdx,
  parseMarkdown,
  slotText,
  toSearchDocs,
  type SearchDoc,
} from "@docpine/core"
import { describe, expect, it } from "vitest"

const doc = (id: string, title: string, heading: string, text: string, project = "sdk"): SearchDoc => ({
  id,
  title,
  heading,
  text,
  project,
  kind: "doc",
})

describe("search", () => {
  const search = createSearch([
    doc("/upload", "Upload", "", "Sends a file to your server."),
    doc("/upload#retry", "Upload", "Retry", "Set retries in UploadOptions to try again."),
    doc("/cli", "CLI", "", "The command line uploads a folder.", "cli"),
  ])
  it("ranks titles above text, and finds parts of names, prefixes and typos", () => {
    expect(search("upload")[0]!.id).toBe("/upload")
    expect(search("options").map((hit) => hit.id)).toEqual(["/upload#retry"])
    expect(search("uploadop")[0]!.id).toBe("/upload#retry")
    expect(search("retires")[0]!.id).toBe("/upload#retry")
  })
  it("finds a page by its title before longer names that start with it", () => {
    const parts = ["ButtonGroup", "ButtonGroupText", "ButtonGroupSeparator"]
    const search = createSearch([
      ...parts.map((name) => doc(`/button-group#${name}`, "Button Group", name, "Groups buttons.")),
      doc("/button-group", "Button Group", "", "Puts buttons side by side."),
      ...["Usage", "Examples", "Accessibility"].map((name) => doc(`/button#${name}`, "Button", name, "Press it.")),
      doc("/button", "Button", "", "Starts an action."),
    ])
    expect(search("button")[0]!.id).toBe("/button")
    expect(search("butto")[0]!.id).toBe("/button")
    expect(search("buton")[0]!.id).toBe("/button")
    expect(search("button group")[0]!.id).toBe("/button-group")
    expect(search("buttongroupt")[0]!.id).toBe("/button-group#ButtonGroupText")
  })
  it("covers one project or all of them", () => {
    expect(search("upload").some((hit) => hit.project === "cli")).toBe(true)
    expect(search("upload", { project: "cli" }).map((hit) => hit.id)).toEqual(["/cli"])
  })
  it("answers a question whose words aren't all in one section", () => {
    expect(search("how do I retry when the moon is full")[0]!.id).toBe("/upload#retry")
  })
  it("cuts a long text around the match", () => {
    const [hit] = createSearch([doc("/a", "A", "", `${"start ".repeat(60)}needle ${"end ".repeat(60)}`)])("needle")
    expect(hit!.excerpt).toContain("needle")
    expect(hit!.excerpt.length).toBeLessThan(200)
    expect(hit!.excerpt).toMatch(/^….*…$/)
  })
})

it("splits a page into sections whose ids match the page's headings", () => {
  const { page } = createPage({
    path: "a",
    text: "---\ntitle: A\ndescription: About it\n---\n\nIntro\n\n## Same\n\n- one\n- two\n\n```ts\nhidden()\n```\n\n## Same\n\n| x | y |\n| - | - |\n| 1 | 2 |\n",
    format: "mdx",
    file: "a.mdx",
  })
  expect(
    toSearchDocs(page, parseMarkdown(page.body, "mdx")).map(({ id, heading, text }) => [id, heading, text])
  ).toEqual([
    ["/a", "", "About it Intro"],
    ["/a#same", "Same", "one two"],
    ["/a#same-1", "Same", "x y 1 2"],
  ])
})

it("finds what raw HTML shows, and not its tags", () => {
  const text =
    "H<sub>2</sub>O in<br>water, not `<sup>`\n\n<style>\np { color: red }\n</style>\n\n<details>\n<summary>More</summary>\n\nInside\n\n</details>\n"
  const { page } = createPage({ path: "a", text, format: "md", file: "a.md" })
  expect(toSearchDocs(page, parseMarkdown(page.body, "md"))[0]!.text).toBe("H2O in water, not <sup> More Inside")
})

it("gives every section an id of its own, whatever its heading says", () => {
  const text = "## Config\n\n## Setup [#config]\n\n## Again [#config]\n\n## 🎉\n\nParty\n\n##\n\nEmpty\n"
  const { page } = createPage({ path: "a", text, format: "mdx", file: "a.mdx" })
  // The heading that names its id keeps it, since links were written for it.
  expect(page.headings.map(({ id, text }) => [id, text])).toEqual([
    ["config-1", "Config"],
    ["config", "Setup"],
    ["config-2", "Again"],
  ])
  const docs = toSearchDocs(page, parseMarkdown(page.body, "mdx"))
  expect(docs.map((item) => item.id)).toEqual(["/a", "/a#config-1", "/a#config", "/a#config-2"])
  expect(createSearch(docs)("party")[0]!.id).toBe("/a#config-2")
})

it("still searches when two pages ended up at one address", () => {
  expect(createSearch([doc("/a", "One", "", "first"), doc("/a", "Two", "", "second")])("second")).toHaveLength(1)
})

it("makes Markdown safe for MDX without changing what it says", () => {
  const text = markdownToMdx(
    "Use {braces} and <T> in `a<b>{}`.\n\n<!-- gone -->\n\n<div>\n\n```js\nconst a = {}\n```\n"
  )
  expect(() => parseMarkdown(text, "mdx")).not.toThrow()
  expect(text).not.toContain("gone")
  expect(text).toContain("`a<b>{}`")
})

it("writes a control's value the way JSX would", () => {
  const attribute = { kind: "attribute", attribute: "size" } as const
  expect(slotText(attribute, "lg")).toBe(' size="lg"')
  expect(slotText(attribute, 'a"b')).toBe(' size={"a\\"b"}')
  expect(slotText(attribute, 3)).toBe(" size={3}")
  expect(slotText(attribute, true)).toBe(" size")
  expect(slotText({ kind: "child" }, "Save")).toBe("Save")
  expect(slotText({ kind: "child" }, "a < b")).toBe('{"a < b"}')
  expect(slotText({ kind: "value" }, "x")).toBe('"x"')
})
