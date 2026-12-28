import path from "node:path"

import { mapHtml, parseMarkdown, type Problem, type ResolvedLink, type SourcePage } from "@docpine/core"
import type { Code, Image, Root, RootContent, TableCell } from "mdast"
import type { PeleError } from "pele"
import { SKIP, visit } from "unist-util-visit"

import { hash } from "./cache.js"
import { languageName, type Highlighter } from "./highlight.js"
import { readImage } from "./images.js"
import { Identifier, isJsx, jsx, ownNames, prop, type JsxElement } from "./nodes.js"
import { packageCommands } from "./packages.js"
import { importedNames, readPreview, type PreviewSource } from "./preview.js"
import { readRegistryItem, type RegistryOptions } from "./registry.js"
import { readSnippet } from "./snippets.js"
import type { TypeReader, TypeRow } from "./typedoc.js"

export type ExpandOptions = {
  root: string
  /** The previews folders, absolute. */
  previews: string[]
  /**
   * Changes a preview's or a registry item's code before it's shown, such as to
   * what an install command writes. Several versions, by name, become tabs.
   */
  showCode?: ShowCode
  registry?: RegistryOptions
  types: TypeReader
  highlighter: Highlighter
  /** Reads `$x$` and `$$` blocks as math. */
  math?: boolean
  /** The module to import for each component a page can use without importing it. */
  components: () => Map<string, string>
  /** Turns an href from a page into the one to render. */
  link: (page: SourcePage, href: string) => ResolvedLink
}

export type ShowCode = (code: string, file: string) => ShownCode | Promise<ShownCode>
type ShownCode = string | { sync?: string; versions: Record<string, string> }

export type Expansion = {
  problems: Problem[]
  /** Files the page was made from, besides its own. */
  deps: Set<string>
  /** Default imports to add, by local name. */
  imports: Map<string, string>
}

const text = (value: string): RootContent => ({ type: "text", value })
const paragraph = (...children: RootContent[]) => ({ type: "paragraph", children }) as RootContent
const fence = (lang: string, value: string, meta?: string): Code => ({
  type: "code",
  lang,
  value,
  meta: meta ?? null,
})

/** Reads `title="..."` and `file="..."` from a code block's first line. */
export function readMeta(meta = "") {
  const values: Record<string, string> = {}
  const rest = meta.replace(/(\w+)=(?:"([^"]*)"|'([^']*)')/g, (_, key: string, double?: string, single?: string) => {
    values[key] = double ?? single ?? ""

    return ""
  })

  return { ...values, rest: rest.trim() } as {
    title?: string
    file?: string
    rest: string
  }
}

/**
 * Fills in what a page takes from other files: snippets, types, previews and
 * registry items. `target` is the site, or the page's plain Markdown copy.
 */
export async function expand(
  tree: Root,
  page: SourcePage,
  target: "site" | "markdown",
  options: ExpandOptions
): Promise<Expansion> {
  const { root, types, highlighter, previews, registry } = options
  const problems: Problem[] = []
  const deps = new Set<string>()
  const imports = new Map<string, string>()
  const file = page.source ?? page.id
  const site = target === "site"
  // The width of the text, unless the page lays itself out.
  const column = page.frontmatter.layout === "page" ? undefined : 768

  const report = (node: { position?: { start: { line: number; column: number } } }, message: string, offset = 0) =>
    problems.push({
      file,
      ...(page.source &&
        node.position && {
          line: node.position.start.line + offset,
          column: node.position.start.column,
        }),
      message,
    })

  const need = (node: JsxElement, name: string) => {
    const value = prop(node, name)

    if (value === undefined) throw new Error(`<${node.name}> needs a \`${name}\` written as text`)

    return value
  }

  const readTable = (node: JsxElement): TypeRow[] => {
    const data = prop(node, "data")

    if (data) return JSON.parse(data) as TypeRow[]

    const { value, deps: used } = types.table(need(node, "file"), need(node, "type"))
    used.forEach((dep) => deps.add(dep))

    return value
  }

  const preview = async (node: JsxElement) => {
    const source = await readPreview(previews, need(node, "name"))
    deps.add(source.file)

    return source
  }

  const tabs = (panels: { label: string; children: RootContent[] }[], sync?: string) =>
    jsx(
      "CodeTabs",
      { sync, labels: panels.map((panel) => panel.label) },
      panels.map(({ label, children }, index) => jsx("TabPanel", { index, label }, children))
    )

  const packageTabs = (command: string): RootContent[] =>
    site
      ? [
          tabs(
            packageCommands(command).map(({ label, code }) => ({
              label,
              children: [fence("bash", code)],
            })),
            "package-manager"
          ),
        ]
      : [fence("bash", command)]

  const show = async (code: string, from: string, title?: string): Promise<RootContent[]> => {
    const shown = options.showCode ? await options.showCode(code, from) : code
    const meta = title && `title="${title}"`
    const lang = path.extname(from).slice(1) || "text"

    if (typeof shown === "string") return [fence(lang, shown.trimEnd(), meta)]

    const versions = Object.entries(shown.versions)

    if (!site) return [fence(lang, versions[0]![1].trimEnd(), meta)]

    // Highlighting makes code about six times as big, so only the version most people see gets it.
    return [
      tabs(
        versions.map(([label, text], index) => ({
          label,
          children: [fence(index ? "text" : lang, text.trimEnd(), meta)],
        })),
        shown.sync
      ),
    ]
  }

  // Each returns what takes the element's place, or undefined to leave it.
  const elements: Record<string, (node: JsxElement) => Promise<RootContent[] | undefined> | RootContent[] | undefined> =
    {
      PackageTabs: (node) => packageTabs(need(node, "command")),

      CodeTabs(node) {
        if (!site) return node.children as RootContent[]

        // Already has its panels when it was written that way in this function.
        if (node.children.some((child) => isJsx(child) && child.name === "TabPanel")) return undefined

        const blocks = (node.children as RootContent[]).filter((child) => child.type !== "text" || child.value.trim())

        return [
          tabs(
            blocks.map((child) => {
              if (child.type !== "code") throw new Error("<CodeTabs> can hold only code blocks")

              const { title } = readMeta(child.meta ?? "")

              return {
                label: title ?? languageName(child.lang ?? "text"),
                children: [{ ...child, meta: (child.meta ?? "").replace(/\btitle=(["']).*?\1/, "") }],
              }
            }),
            prop(node, "sync")
          ),
        ]
      },

      Tabs(node) {
        // The Markdown copy shows each tab under its title.
        if (!site) return undefined

        const items = (node.children as RootContent[]).filter((child) => child.type !== "text" || child.value.trim())

        return [
          tabs(
            items.map((child) => {
              if (!isJsx(child) || child.name !== "Tab") throw new Error("<Tabs> can hold only <Tab>")

              return { label: need(child, "title"), children: child.children as RootContent[] }
            }),
            prop(node, "sync")
          ),
        ]
      },

      async Preview(node) {
        const source = await preview(node)
        const live = Object.keys(source.controls).length > 0
        // A demo that only wraps another file can show that one instead.
        const other = prop(node, "source")
        const snippet = other ? await readSnippet(root, other) : undefined

        if (snippet) deps.add(snippet.file)

        const code = snippet
          ? await show(snippet.code, snippet.file)
          : live
            ? [site ? await previewCode(source) : fence("tsx", source.code)]
            : await show(source.code, source.file)

        if (!site) return code

        const name = `DocpinePreview${imports.size}`
        imports.set(name, source.file)
        const panels = [
          jsx("TabPanel", { index: 0, label: "Preview" }, [
            jsx("div", { className: "preview-frame not-prose" }, [
              live ? jsx("PreviewDemo", { component: new Identifier(name) }) : jsx(name),
            ]),
          ]),
          jsx("TabPanel", { index: 1, label: "Code" }, code),
        ]

        return [jsx("Preview", { name: prop(node, "name"), ...(live && { controls: source.controls }) }, panels)]
      },

      async Playground(node) {
        const source = await preview(node)

        if (!site) return [fence("tsx", source.code)]

        const name = `DocpinePlayground${imports.size}`
        imports.set(name, `${source.file}?docpine-playground`)

        return [jsx(name, { code: source.code }, [fence("tsx", source.code)])]
      },

      TypeTable(node) {
        const rows = readTable(node)

        if (!site) return [typeTable(rows)]

        return [
          jsx("TypeTable", {
            rows: rows.map((row) => ({
              ...row,
              ...(row.description && {
                description: row.description.replace(/\{@link(?:code|plain)?\s+([^}]*)\}/g, "$1"),
              }),
            })),
          }),
        ]
      },

      async RegistryInstall(node) {
        if (!registry) throw new Error("<RegistryInstall> needs `registry` in docpine.config.ts")

        const { item, sources, command, css, deps: used } = await readRegistryItem(root, registry, need(node, "name"))
        used.forEach((dep) => deps.add(dep))
        const steps: { title: string; body: RootContent[] }[] = []
        const files = await Promise.all(sources.map((source) => show(source.code, source.file, source.path)))
        const dev = [...(item.devDependencies ?? [])]
        const packages = [...(item.dependencies ?? [])]
        const imports = await Promise.all(
          sources
            .filter((source) => /\.[cm]?[jt]sx?$/.test(source.file))
            .map(async (source) => importedNames(await shownText(source.code, source.file), source.file))
        )

        // `shadcn add` brings some packages by itself, such as the icon library. By hand, they're needed too.
        // A package that only types come from is for the editor, and last, in case another file runs it.
        for (const [kind, list] of [
          ["code", packages],
          ["types", dev],
        ] as const)
          for (const specifier of imports.flatMap((item) => item[kind])) {
            const name = /^(?:@[\w.-]+\/)?\w[\w.-]*(?=\/|$)/.exec(specifier)?.[0]

            if (
              name &&
              !["react", "react-dom", "next"].includes(name) &&
              ![...packages, ...dev].some((known) => known.replace(/(.)@.*$/, "$1") === name)
            )
              list.push(name)
          }

        if (packages.length || dev.length)
          steps.push({
            title: "Install the dependencies",
            body: [
              ...(packages.length ? packageTabs(`npm install ${packages.join(" ")}`) : []),
              ...(dev.length ? packageTabs(`npm install -D ${dev.join(" ")}`) : []),
            ],
          })

        if (item.registryDependencies?.length)
          steps.push({
            title: "Add the components it uses",
            body: packageTabs(`npx shadcn@latest add ${item.registryDependencies.join(" ")}`),
          })

        if (css) steps.push({ title: "Add its CSS to your stylesheet", body: [fence("css", css)] })

        steps.push({
          title: "Copy the source into your project",
          body: files.flat(),
        })

        if (!site)
          return [
            fence("bash", command),
            ...steps.flatMap(({ title, body }) => [paragraph(text(`${title}:`)), ...body]),
          ]

        return [
          tabs([
            { label: "Command", children: packageTabs(command) },
            {
              label: "Manual",
              children: [
                jsx(
                  "Steps",
                  {},
                  steps.map(({ title, body }) => jsx("Step", { title }, body))
                ),
              ],
            },
          ]),
        ]
      },
    }

  const shownText = async (code: string, from: string) => {
    const shown = options.showCode ? await options.showCode(code, from) : code

    return typeof shown === "string" ? shown : Object.values(shown.versions)[0]!
  }

  const previewCode = async (source: PreviewSource) => {
    const tree = await highlighter.tree(
      source.code,
      "tsx",
      source.slots.map((slot, index) => ({
        start: slot.start,
        end: slot.end,
        properties: { "data-slot": String(index) },
      }))
    )
    // Each marked range becomes a component that follows its control.
    visit(tree, "element", (node, index, parent) => {
      const slot = source.slots[Number(node.properties["data-slot"] ?? NaN)]

      if (!slot || !parent) return

      delete node.properties["data-slot"]
      parent.children[index!] = jsx(
        "PreviewSlot",
        { control: slot.control, kind: slot.kind, attribute: slot.attribute },
        [node as never]
      ) as never

      return SKIP
    })

    return jsx("CodeBlock", { lang: "tsx" }, [tree as never])
  }

  showAlerts(tree)

  // `Tabs` is a common name, and a page or site can have its own.
  if (ownNames(tree).has("Tabs") || options.components().has("Tabs")) delete elements.Tabs

  // Replacements can hold elements to replace too, so go again until none are left.
  const done = new WeakSet<object>()

  for (let again = true; again;) {
    again = false
    const jobs: {
      node: JsxElement
      parent: { children: RootContent[] }
    }[] = []
    visit(tree, (node, _index, parent) => {
      if (!isJsx(node) || !node.name || !Object.hasOwn(elements, node.name)) return

      if (done.has(node) || !parent) return

      done.add(node)
      jobs.push({ node, parent: parent as { children: RootContent[] } })
    })

    for (const { node, parent } of jobs) {
      try {
        const result = await elements[node.name!]!(node)

        if (!result) continue

        for (const item of result) if (isJsx(item) && item.name === node.name) done.add(item)

        parent.children.splice(parent.children.indexOf(node as RootContent), 1, ...result)
        again = true
      } catch (error) {
        report(node, (error as Error).message)

        // Left in the page, it would also be reported as a component that doesn't exist.
        if (!options.components().has(node.name!)) parent.children.splice(parent.children.indexOf(node), 1)
      }
    }
  }

  // Code blocks: npm commands, snippets, then highlighting.
  const blocks: { node: Code; parent: { children: RootContent[] } }[] = []
  visit(tree, "code", (node, _index, parent) => {
    blocks.push({ node, parent: parent as { children: RootContent[] } })
  })
  await Promise.all(
    blocks.map(async ({ node, parent }) => {
      const swap = (...items: RootContent[]) => parent.children.splice(parent.children.indexOf(node), 1, ...items)

      if (node.lang === "npm") {
        const [item] = packageTabs(node.value)

        if (site) {
          for (const panel of (item as JsxElement).children as JsxElement[])
            panel.children = (await Promise.all(
              (panel.children as unknown as Code[]).map((code) => highlight(code))
            )) as never
        }

        return void swap(item!)
      }

      const meta = readMeta(node.meta ?? "")

      if (meta.file) {
        try {
          const snippet = await readSnippet(root, meta.file)
          deps.add(snippet.file)
          node.value = snippet.code
          node.lang ??= snippet.lang
          meta.title ??= meta.file.replace(/^\.\//, "").replace(/#.*/, "")
        } catch (error) {
          report(node, (error as Error).message)
        }
      }

      if (!site) {
        node.meta = meta.title ? `title="${meta.title}"` : null

        return
      }

      swap(node.lang === "mermaid" ? await diagram(node, meta.title) : await highlight(node, meta))
    })
  )

  if (site) {
    await Promise.all(imagesOf(tree).map(showImage))

    if (options.math) await showMath()
  }

  /** Drawn at build time. Its colors are CSS variables, so it follows the site's theme. */
  async function diagram(node: Code, title?: string) {
    const { render } = await import("pele")
    // Ids are shared by everything on a page, and a page can show a part that has diagrams too.
    const idPrefix = `diagram-${hash(
      page.id,
      blocks.findIndex((block) => block.node === node)
    ).slice(0, 8)}`

    try {
      const { svg, width } = render(node.value, { idPrefix, maxWidth: column })

      return jsx("Diagram", { title, svg, width: Math.ceil(width) })
    } catch (error) {
      const { code, message, snippet, line } = error as PeleError
      // The message lists names from the grammar. The line, with a mark below the mistake, says more.
      const detail = code === "syntax" && snippet ? `there's a mistake here:\n${snippet}` : message
      report(node, `can't draw the diagram: ${detail}`, line)

      return jsx("Diagram", { title, svg: "", width: 0 })
    }
  }

  /** Written as MathML, which browsers show without a script, a stylesheet or fonts. */
  async function showMath() {
    const found: {
      node: Extract<RootContent, { type: "math" | "inlineMath" }>
      parent: { children: RootContent[] }
    }[] = []
    visit(tree, (node, _index, parent) => {
      if (node.type === "math" || node.type === "inlineMath")
        found.push({ node, parent: parent as { children: RootContent[] } })
    })

    if (!found.length) return

    const { default: katex } = await import("katex")

    for (const { node, parent } of found) {
      const isBlock = node.type === "math"

      try {
        const __html = katex.renderToString(node.value, { output: "mathml", displayMode: isBlock, strict: "ignore" })
        const math = isBlock
          ? jsx("div", { className: "math-block", tabIndex: 0, dangerouslySetInnerHTML: { __html } })
          : jsx("span", { dangerouslySetInnerHTML: { __html } })
        parent.children.splice(parent.children.indexOf(node), 1, math)
      } catch (error) {
        report(node, `can't read the math: ${(error as Error).message.replace("KaTeX parse error: ", "")}`)
      }
    }
  }

  /** Smaller copies for small screens, a fixed size so the page doesn't jump, and a larger view. */
  async function showImage({ node, parent, isLink }: ReturnType<typeof imagesOf>[number]) {
    const image = /^\/(?!\/)/.test(node.url) ? await readImage(root, node.url) : undefined

    if (image) deps.add(image.file)

    parent.children.splice(
      parent.children.indexOf(node),
      1,
      jsx("MarkdownImage", {
        src: node.url,
        alt: node.alt ?? "",
        title: node.title ?? undefined,
        // A drawing often has no size of its own, and then fills the page.
        ...(image && !image.isDrawing && { width: image.width, height: image.height }),
        ...(image?.copies.length && {
          srcSet: image.copies.map((copy) => `${options.link(page, copy.url).url} ${copy.width}w`).join(", "),
          sizes: `min(100vw, ${Math.min(image.width, column ?? Infinity)}px)`,
        }),
        // Only worth it for an image that the page shrinks, and a link already does something else.
        ...(image && image.width > 768 && !isLink && { zoom: true }),
      })
    )
  }

  async function highlight(node: Code, meta = readMeta(node.meta ?? "")) {
    const lang = node.lang ?? "text"
    let html = ""

    try {
      const result = await highlighter.html(node.value, lang, meta.rest)
      html = result.html
      result.files.forEach((used) => deps.add(used))
    } catch (error) {
      for (const { message, line } of sampleErrors(error as Error, node.value)) report(node, message, line)
    }

    return jsx("CodeBlock", { lang, title: meta.title, html })
  }

  // Links follow the site's URLs, with the base path in front.
  visit(tree, (node) => {
    if (node.type === "link" || node.type === "image" || node.type === "definition")
      node.url = options.link(page, node.url).url

    if (node.type === "html") {
      node.value = mapHtml(node.value, (name, value) =>
        name === "href" || name === "src" ? options.link(page, value).url : undefined
      )

      for (const [, name] of node.value.matchAll(/<([A-Z]\w*)/g))
        if (Object.hasOwn(elements, name!) || options.components().has(name!))
          report(node, `<${name}> is a component, and only .mdx files can hold those. Rename this file to use it`)
    }

    if (isJsx(node))
      for (const item of node.attributes)
        if (
          item.type === "mdxJsxAttribute" &&
          (item.name === "href" || item.name === "src") &&
          typeof item.value === "string"
        )
          item.value = options.link(page, item.value).url
  })

  return { problems, deps, imports }
}

const alerts: Record<string, { type: string; title?: string }> = {
  NOTE: { type: "note" },
  TIP: { type: "tip" },
  IMPORTANT: { type: "note", title: "Important" },
  WARNING: { type: "warning" },
  CAUTION: { type: "danger", title: "Caution" },
}

/** Turns GitHub's `> [!NOTE]` quotes into callouts. */
function showAlerts(tree: Root) {
  visit(tree, "blockquote", (node, index, parent) => {
    const [first] = node.children
    const start = first?.type === "paragraph" ? first.children[0] : undefined

    if (first?.type !== "paragraph" || start?.type !== "text") return

    const match = /^\[!(\w+)\][ \t]*(\n|$)/.exec(start.value)
    const alert = match && alerts[match[1]!.toUpperCase()]

    // As on GitHub, the marker has a line to itself.
    if (!alert || (!match[2] && first.children.length > 1)) return

    start.value = start.value.slice(match[0].length)

    if (!start.value) first.children.shift()

    if (!first.children.length) node.children.shift()

    parent!.children[index!] = { ...jsx("Callout", alert, node.children as RootContent[]), position: node.position }
  })
}

/** The images written in Markdown, and whether each is part of a link. */
function imagesOf(tree: Root) {
  const linked = new Set<object>()
  const images: { node: Image; parent: { children: RootContent[] }; isLink: boolean }[] = []
  visit(tree, (node, _index, parent) => {
    if (node.type === "link" || node.type === "linkReference" || (isJsx(node) && prop(node, "href") !== undefined))
      visit(node, "image", (image) => void linked.add(image))

    if (node.type === "image")
      images.push({ node, parent: parent as { children: RootContent[] }, isLink: linked.has(node) })
  })

  return images
}

/** Finds the type errors, and their lines, in what Twoslash throws. */
function sampleErrors(error: Error, code: string) {
  const found = [...error.message.matchAll(/^ +\[(\d+)\] (\d+) - (.*(?:\n {3,}.*)*)/gm)]

  if (!found.length) return [{ message: `can't show the code sample: ${error.message.trim()}`, line: 0 }]

  return found.map(([, number, offset, message]) => ({
    message: `type error in the code sample: ${message!.trim()} (TS${number})`,
    // The line of the fence comes first.
    line: code.slice(0, Number(offset)).split("\n").length,
  }))
}

function typeTable(rows: TypeRow[]): RootContent {
  const cell = (value: string, code = false): TableCell => ({
    type: "tableCell",
    children: value
      ? code
        ? [{ type: "inlineCode", value }]
        : ((parseMarkdown(value.replaceAll("\n", " "), "md").children[0] as { children?: TableCell["children"] })
            ?.children ?? [])
      : [],
  })

  return {
    type: "table",
    children: [
      {
        type: "tableRow",
        children: ["Name", "Type", "Default", "Description"].map((name) => cell(name)),
      },
      ...rows.map((row) => ({
        type: "tableRow" as const,
        children: [
          cell(row.name + (row.required ? "" : "?"), true),
          cell(row.type, true),
          cell(row.default ?? "", true),
          cell([row.deprecated && `Deprecated: ${row.deprecated}`, row.description].filter(Boolean).join(" ")),
        ],
      })),
    ],
  }
}
