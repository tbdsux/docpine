import GithubSlugger, { slug } from "github-slugger"
import type { Heading as HeadingNode, Root } from "mdast"
import { toString } from "mdast-util-to-string"
import remarkGfm from "remark-gfm"
import remarkMdx from "remark-mdx"
import remarkParse from "remark-parse"
import remarkStringify from "remark-stringify"
import { unified, type PluggableList } from "unified"
import { SKIP, visit } from "unist-util-visit"

import type { Heading, Link } from "./types.js"

const mdxWriter = unified().use(remarkStringify, { bullet: "-" }).use(remarkGfm).use(remarkMdx)

/** Reads a page the way the MDX compiler does. Without the page's plugins, syntax they add is an error or plain text. */
export function parseMarkdown(text: string, format: "md" | "mdx", plugins: PluggableList = []): Root {
  return unified()
    .use(remarkParse)
    .use(format === "mdx" ? [remarkMdx] : [])
    .use(remarkGfm)
    .use(plugins)
    .parse(text)
}

export function writeMarkdown(tree: Root, plugins: PluggableList = []): string {
  return unified().use(remarkStringify, { bullet: "-" }).use(remarkGfm).use(plugins).stringify(tree)
}

/** Turns plain Markdown, which may hold `{` or `<`, into MDX with the same text. */
export function markdownToMdx(text: string): string {
  const tree = parseMarkdown(text, "md")
  visit(tree, "html", (node, index, parent) => {
    // MDX has no raw HTML. Comments go, and a tag stays readable as text.
    const value = node.value.replace(/<!--[\s\S]*?-->/g, "").trim()
    const inline = { type: "text" as const, value }
    parent!.children[index!] =
      parent!.type === "root" || parent!.type === "blockquote"
        ? { type: "paragraph", children: value ? [inline] : [] }
        : inline
  })

  return mdxWriter.stringify(tree)
}

/**
 * Gives each attribute in raw HTML, which only plain Markdown has, to `change`, which can return a new value. `line`
 * counts from the start of the HTML. Comments go, since they aren't for readers.
 */
export function mapHtml(
  html: string,
  change: (name: string, value: string, line: number) => string | undefined
): string {
  return html.replace(/<!--[\s\S]*?(?:-->|$)|<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi, (tag: string, start: number) =>
    tag.startsWith("<!--")
      ? ""
      : tag.replace(
          /(\s)([^\s=>"'/]+)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/g,
          (attribute: string, space: string, name: string, quoted: string, at: number) => {
            const line = html.slice(0, start + at + 1).split("\n").length - 1
            const value = change(name.toLowerCase(), quoted.replace(/^(["'])([\s\S]*)\1$/, "$2"), line)

            return value === undefined ? attribute : `${space}${name}="${value.replaceAll('"', "&quot;")}"`
          }
        )
  )
}

/**
 * Sets the id of every heading and returns them. Links, the page outline and the
 * rendered page all go through here, so their ids can't differ.
 */
export function setHeadingIds(tree: Root) {
  // The ids that headings name come first, so no other heading can take one before its owner.
  const named = new Map<string, HeadingNode>()
  visit(tree, "heading", (node) => {
    // `## Log in [#login]` names its own id, so a link survives a new title.
    const last = node.children.at(-1)
    const own = last?.type === "text" ? /\s*\[#([\w-]+)\]\s*$/.exec(last.value) : null

    if (own) (last as { value: string }).value = (last as { value: string }).value.slice(0, own.index)

    const id = own?.[1] ?? (node.data as { hProperties?: { id?: string } } | undefined)?.hProperties?.id

    if (!id) return

    const data = (node.data ??= {}) as { hProperties?: Record<string, unknown> }
    data.hProperties = { ...data.hProperties, id }

    if (!named.has(id)) named.set(id, node)
  })

  const slugger = new GithubSlugger()
  const headings: { id: string; text: string; level: number }[] = []
  visit(tree, "heading", (node) => {
    const text = toString(node, { includeHtml: false })
    const data = (node.data ??= {}) as { hProperties?: { id?: string } }
    let id = data.hProperties?.id ?? ""

    if (named.get(id) !== node) {
      const name = id || text

      // A heading without letters or numbers, such as an emoji, has nothing to make an id from.
      do id = slug(name) && slugger.slug(name)
      while (named.has(id))

      data.hProperties = { ...data.hProperties, id: id || undefined }
    }

    headings.push({ id, text, level: node.depth })
  })

  return headings
}

type JsxNode = {
  type: string
  position?: { start: { line: number; column: number } }
  attributes: { type: string; name?: string; value?: unknown }[]
}

/** Reads what other pages and the checks need from a page's text. */
export function outline(body: string, format: "md" | "mdx", plugins?: PluggableList) {
  const tree = parseMarkdown(body, format, plugins)
  const all = setHeadingIds(tree)
  const ids = all.flatMap((heading) => heading.id || [])
  const links: Link[] = []
  const add = (href: string, node: Pick<JsxNode, "position">) => {
    const { line = 1, column = 1 } = node.position?.start ?? {}
    links.push({ href, line, column })
  }

  visit(tree, (node) => {
    if (node.type === "link" || node.type === "image" || node.type === "definition") add(node.url, node)

    if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
      const jsx = node as unknown as JsxNode

      for (const { name, value } of jsx.attributes) {
        if (typeof value !== "string") continue

        if (name === "href" || name === "src") add(value, jsx)

        if (name === "id") ids.push(value)
      }
    }

    if (node.type === "html") {
      const { line: first = 1, column = 1 } = node.position?.start ?? {}
      mapHtml(node.value, (name, value, line) => {
        if (name === "href" || name === "src")
          links.push({ href: value, line: first + line, column: line ? 1 : column })

        // `<a name="setup">` is the old way to give a link a place to go to.
        if (name === "id" || name === "name") ids.push(value)

        return undefined
      })
    }
  })
  // A heading in a closed tab isn't on the page, so the page's outline can't lead to it.
  const hidden = new Set<string>()
  visit(tree, (node) => {
    if (!("name" in node) || node.name !== "Tabs") return undefined

    visit(
      node,
      "heading",
      (heading) => void hidden.add((heading.data as { hProperties: { id: string } }).hProperties.id)
    )

    return SKIP
  })
  const h1 = all.find((heading) => heading.level === 1)?.text
  const headings: Heading[] = all.filter(({ id, level }) => id && level > 1 && !hidden.has(id))

  return { tree, h1, headings, ids, links }
}

/** Minutes, at 200 words each. */
export function readingTime(tree: Root) {
  // Counts words in languages that don't put spaces between them too.
  const words = new Intl.Segmenter("en", { granularity: "word" })
  const text = tree.children.map((node) => toString(node, { includeHtml: false })).join("\n")

  return Math.max(1, Math.round([...words.segment(text)].filter((part) => part.isWordLike).length / 200))
}
