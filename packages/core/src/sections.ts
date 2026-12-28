import type { Root } from "mdast"
import { toString } from "mdast-util-to-string"
import { visit } from "unist-util-visit"

import { setHeadingIds } from "./markdown.js"
import type { Page, SearchDoc } from "./types.js"

/** Splits a page into one search doc per section. `tree` is the page as plain Markdown. */
export function toSearchDocs(page: Page, tree: Root): SearchDoc[] {
  setHeadingIds(tree)
  // Readers search for what raw HTML shows, not for its tags.
  visit(tree, "html", (node) => {
    node.value = node.value.replace(
      /<(script|style)\b[\s\S]*?<\/\1\s*>|<\/?[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi,
      // A tag inside a sentence, such as the `<sub>` in H<sub>2</sub>O, doesn't split a word.
      (tag) => (tag === node.value && !/^<br\b/i.test(tag) ? "" : " ")
    )
  })
  const doc = (heading: string, id: string): SearchDoc => ({
    id: page.url + (id && `#${id}`),
    project: page.project,
    kind: page.kind,
    title: page.title,
    heading,
    text: "",
  })
  const docs = [doc("", "")]
  const parts: string[][] = [page.description ? [page.description] : []]

  for (const node of tree.children) {
    if (node.type === "heading") {
      const { id } = (node.data as { hProperties: { id?: string } }).hProperties
      const text = toString(node)

      if (!id || node.depth === 1 || node.depth > 3) {
        parts.at(-1)!.push(text)
        continue
      }

      docs.push(doc(text, id))
      parts.push([])
    } else if (node.type !== "code") {
      parts.at(-1)!.push(blockText(node))
    }
  }

  docs.forEach((item, i) => {
    item.text = parts[i]!.join(" ").replace(/\s+/g, " ").trim()
  })

  return docs
}

// toString joins table cells and list items without a space.
function blockText(node: object): string {
  if (!("children" in node)) return toString(node)

  const children = node.children as { type: string }[]
  const inline = !children.some((child) =>
    ["tableRow", "tableCell", "listItem", "paragraph", "list", "table", "blockquote"].includes(child.type)
  )

  return inline
    ? toString(node)
    : children
        .filter((child) => child.type !== "code")
        .map(blockText)
        .join(" ")
}
