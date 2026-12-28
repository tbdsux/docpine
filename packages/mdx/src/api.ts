import { markdownToMdx } from "@docpine/core"

import type { ApiExport, TypeRow } from "./typedoc.js"

const kinds: Record<ApiExport["kind"], string> = {
  function: "Functions",
  class: "Classes",
  interface: "Interfaces",
  type: "Types",
  enum: "Enums",
  variable: "Variables",
}

/** Writes one MDX page for each export, and an index that lists them. */
export function apiPages(
  exports: ApiExport[],
  { base, title }: { base: string; title: string }
): { path: string; text: string }[] {
  const taken = new Set(["index"])
  const paths = new Map<ApiExport, string>()

  for (const item of exports) {
    let path = item.name

    // `Upload` and `upload` would be one file on macOS and Windows.
    for (let count = 1; taken.has(path.toLowerCase()); count++)
      path = `${item.name}-${item.kind}${count > 1 ? `-${count}` : ""}`

    taken.add(path.toLowerCase())
    paths.set(item, path)
  }

  const link = (item: ApiExport) => `[\`${item.name}\`](${base}/${paths.get(item)})`

  /** Resolves `{@link name}` and makes the comment safe to use in MDX. */
  const prose = (text: string) =>
    markdownToMdx(
      text.replace(/\{@link(?:code|plain)?\s+([^\s|}]+)[\s|]*([^}]*)\}/g, (_, target: string, label: string) => {
        const item = exports.find((entry) => entry.name === target)

        if (/^https?:/.test(target)) return `[${label || target}](${target})`

        return item ? link(item) : `\`${label || target}\``
      })
    ).trim()

  const table = (rows: TypeRow[]) => `<TypeTable data={${JSON.stringify(JSON.stringify(rows))}} />`

  const page = (item: ApiExport) => {
    const code = (text: string) => `\`\`\`ts\n${text}\n\`\`\``
    const parts = [
      item.deprecated && `<Callout type="warning" title="Deprecated">\n\n${prose(item.deprecated)}\n\n</Callout>`,
      code(item.signature),
      item.params.length && `## Parameters\n\n${table(item.params)}`,
      item.returns &&
        item.returns.type !== "void" &&
        `## Returns\n\n\`${item.returns.type.replaceAll("`", "'")}\`${item.returns.description && `\n\n${prose(item.returns.description)}`}`,
      item.properties.length && `## Properties\n\n${table(item.properties)}`,
      item.methods.length &&
        `## Methods\n\n${item.methods
          .map((method) =>
            [`### ${method.name}`, code(method.signature), prose(method.description)].filter(Boolean).join("\n\n")
          )
          .join("\n\n")}`,
      item.examples.length &&
        `## Example\n\n${item.examples
          .map((example) => (example.includes("```") ? prose(example) : code(example)))
          .join("\n\n")}`,
    ]
    // The first paragraph goes under the title; the rest opens the page.
    const [first = "", ...rest] = prose(item.description).split("\n\n")

    return [
      frontmatter(
        item.name,
        first
          .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replaceAll("`", "")
          .replaceAll("\\", "")
          .trim()
      ),
      rest.join("\n\n"),
      ...parts,
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  const groups = Object.entries(kinds).flatMap(([kind, label]) => {
    const items = exports.filter((item) => item.kind === kind)

    if (!items.length) return []

    const rows = items.map((item) => {
      const summary = prose(item.description).split("\n\n")[0]!

      return `- ${link(item)}${summary && `: ${summary.replaceAll("\n", " ")}`}`
    })

    return `## ${label}\n\n${rows.join("\n")}`
  })

  return [
    {
      path: "index",
      text: [frontmatter(title, "Everything this package exports."), ...groups].join("\n\n"),
    },
    ...exports.map((item) => ({ path: paths.get(item)!, text: page(item) })),
  ]
}

const frontmatter = (title: string, description: string) =>
  `---\ntitle: ${JSON.stringify(title)}\n${description && `description: ${JSON.stringify(description.replaceAll("\n", " "))}\n`}---`
