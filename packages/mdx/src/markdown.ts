import { parseMarkdown, setHeadingIds, type SourcePage } from "@docpine/core"
import type { ListItem, Root, RootContent } from "mdast"
import type { PluggableList } from "unified"

import { DocpineError } from "./error.js"
import { expand, type ExpandOptions } from "./expand.js"
import { isJsx, prop, type JsxElement } from "./nodes.js"

/** A page as plain Markdown: no JSX, with the code its previews show. */
export async function toMarkdown(page: SourcePage, options: ExpandOptions, plugins?: PluggableList) {
  const tree = parseMarkdown(page.body, page.format, plugins)
  // Takes the ids out of the titles, and keeps them for the search sections.
  setHeadingIds(tree)
  const { problems, deps } = await expand(tree, page, "markdown", options)

  if (problems.length) throw new DocpineError(problems)

  tree.children = plain(tree.children)

  return { tree, deps }
}

const strong = (value: string): RootContent => ({
  type: "strong",
  children: [{ type: "text", value }],
})

function plain(nodes: RootContent[], inline = false): RootContent[] {
  return nodes.flatMap((node): RootContent[] => {
    if (node.type === "mdxjsEsm") return []

    if (node.type === "mdxFlowExpression" || node.type === "mdxTextExpression") {
      // `{"text"}` and `{" "}` are how MDX escapes text.
      const match = /^\s*(["'`])([\s\S]*)\1\s*$/.exec(node.value)

      return match && !match[2]!.includes("${") ? [{ type: "text", value: match[2]! }] : []
    }

    // Raw HTML stays, unless it was only a comment.
    if (node.type === "html" && !node.value.trim()) return []

    if (isJsx(node)) return element(node, inline)

    if ("children" in node) {
      const isInline = node.type === "paragraph" || node.type === "heading"
      ;(node as { children: RootContent[] }).children = plain(node.children as RootContent[], inline || isInline)
    }

    return [node]
  })
}

function element(node: JsxElement, inline: boolean): RootContent[] {
  const children = plain(node.children as RootContent[], inline)
  const title = prop(node, "title")
  const href = prop(node, "href")

  switch (node.name) {
    case "Callout":
      return [
        {
          type: "blockquote",
          children: [
            { type: "paragraph", children: [strong(title ?? label(prop(node, "type")))] },
            ...blocks(children),
          ],
        } as RootContent,
      ]
    case "Cards":
      return [{ type: "list", spread: false, children: children as ListItem[] }]
    case "Card": {
      const words = children.flatMap((child) =>
        child.type === "paragraph" ? child.children : [child]
      ) as RootContent[]
      const name = { type: "text", value: title ?? href ?? "" } as RootContent

      return [
        {
          type: "listItem",
          spread: false,
          children: [
            {
              type: "paragraph",
              children: [
                href ? { type: "link", url: href, children: [name] } : name,
                ...(words.length ? [{ type: "text", value: ": " }, ...words] : []),
              ],
            },
          ],
        } as RootContent,
      ]
    }

    case "a":
      return href ? [{ type: "link", url: href, children } as RootContent] : children
    case "img": {
      const src = prop(node, "src")

      return src ? [{ type: "image", url: src, alt: prop(node, "alt") ?? "" }] : []
    }

    case "br":
      return inline ? [{ type: "break" }] : []
    default:
      return title && !inline
        ? [{ type: "paragraph", children: [strong(title)] } as RootContent, ...children]
        : children
  }
}

const label = (type = "note") => type.charAt(0).toUpperCase() + type.slice(1)

/** Loose text needs a paragraph around it inside a block. */
const blocks = (nodes: RootContent[]) =>
  nodes.some((node) => node.type === "text") ? [{ type: "paragraph", children: nodes } as RootContent] : nodes

export type { Root }
