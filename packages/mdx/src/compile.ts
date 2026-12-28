import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { setHeadingIds, syntaxProblem, type Problem, type SourcePage } from "@docpine/core"
import { compile as compileMdx, nodeTypes } from "@mdx-js/mdx"
import type { Element, Root as HastRoot } from "hast"
import type { Root, RootContent } from "mdast"
import rehypeRaw from "rehype-raw"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import type { Pluggable, PluggableList } from "unified"
import ts from "typescript"
import { SKIP, visit } from "unist-util-visit"

import { createCache, hash } from "./cache.js"
import { DocpineError } from "./error.js"
import { expand, type ExpandOptions } from "./expand.js"
import { createHighlighter, type CodeTheme } from "./highlight.js"
import { toMarkdown } from "./markdown.js"
import { componentsIn, importNode, isJsx, ownNames } from "./nodes.js"
import { createTypeReader } from "./typedoc.js"

export type CompilerOptions = Omit<ExpandOptions, "types" | "highlighter"> & {
  /** Changes whenever the site's URLs do, since a page's links depend on them. */
  linksKey: () => string
  /** The Shiki themes for code. */
  codeTheme?: CodeTheme
  remarkPlugins?: PluggableList
  rehypePlugins?: PluggableList
  /** Where to keep compiled pages. Leave it out to always compile. */
  cache?: string
}

export function createCompiler(options: CompilerOptions) {
  const highlighter = createHighlighter(options.root, options.codeTheme)
  const types = createTypeReader(options.root)
  const expandOptions: ExpandOptions = { ...options, types, highlighter }
  const plugins = [options.remarkPlugins, options.rehypePlugins].map((list) =>
    // A plugin can't be hashed, but its source and settings can.
    JSON.stringify(list ?? [], (_, value: unknown) => (typeof value === "function" ? value.toString() : value))
  )
  const { cached, prune } = createCache(options.cache)
  // Nobody can fix a `$` in a generated page, such as a price in a release's notes.
  const hasMath = (page: { source?: string }) => !!options.math && !!page.source
  /** The remark plugins a page needs to be read, which add syntax. */
  const pluginsOf = (page: { source?: string }): PluggableList => [
    ...(hasMath(page) ? [remarkMath] : []),
    ...(options.remarkPlugins ?? []),
  ]
  const keyOf = (use: string, page: SourcePage) =>
    hash(
      use,
      compilerKey,
      // Compiled pages import files by their full path.
      options.root,
      ts.version,
      page.body,
      page.format,
      page.id,
      page.url,
      options.linksKey(),
      [...options.components()],
      options.previews,
      options.registry,
      options.showCode?.toString(),
      options.codeTheme,
      hasMath(page),
      page.frontmatter.layout,
      plugins
    )

  return {
    types,
    prune,
    pluginsOf,

    /** Compiles a page to JavaScript. Throws a DocpineError with every problem found. */
    compile: (page: SourcePage) =>
      cached(keyOf("site", page), async () => {
        const deps = new Set<string>()

        try {
          const file = await compileMdx(
            { value: page.body, path: page.source ?? `${page.id}.mdx` },
            {
              format: page.format,
              remarkPlugins: [
                remarkGfm,
                ...pluginsOf(page),
                () => async (tree: Root) => {
                  setHeadingIds(tree)
                  checkHandlers(tree, page)
                  const result = await expand(tree, page, "site", expandOptions)
                  result.deps.forEach((dep) => deps.add(dep))
                  const problems = [...result.problems, ...addImports(tree, page, result.imports, options.components())]

                  if (problems.length) throw new DocpineError(problems)
                },
              ],
              // Pages in plain Markdown get JSX from Docpine too, and `element`
              // is highlighted code, which is HTML already.
              remarkRehypeOptions: {
                passThrough: ["element" as "html", "mdxJsxFlowElement", "mdxJsxTextElement", "mdxjsEsm"],
              },
              rehypePlugins: [
                // Without this, the compiler leaves out the raw HTML of plain Markdown.
                ...(page.format === "md" ? [[rehypeRaw, { passThrough: [...nodeTypes] }] as Pluggable] : []),
                ...(options.rehypePlugins ?? []),
                () => finishHtml,
              ],
            }
          )

          return { value: String(file), deps }
        } catch (error) {
          throw asDocpineError(error, page)
        }
      }),

    /** The page as plain Markdown, for the `.md` copies, search and agents. */
    markdown: (page: SourcePage) =>
      cached(keyOf("markdown", page), async () => {
        const { tree, deps } = await toMarkdown(page, expandOptions, pluginsOf(page))

        return { value: tree, deps }
      }),

    /** Call this when a file changed, so types are read again. */
    invalidate(file: string) {
      if (types.isUsed(file)) types.reset()

      if (highlighter.files.has(file)) highlighter.reset()
    },
  }
}

export type Compiler = ReturnType<typeof createCompiler>

// The compiler's own code is part of every key, so an update never uses old results.
const compilerKey = hash(
  [import.meta.dirname, path.dirname(fileURLToPath(import.meta.resolve("@docpine/core")))].flatMap((folder) =>
    readdirSync(folder)
      .filter((file) => file.endsWith(".js"))
      .sort()
      .map((file) => readFileSync(path.join(folder, file), "utf8"))
  )
)

function asDocpineError(error: unknown, page: SourcePage) {
  const cause = (error as { cause?: unknown }).cause

  if (error instanceof DocpineError) return error

  if (cause instanceof DocpineError) return cause

  return new DocpineError([syntaxProblem(error, page.source ?? page.id)])
}

// A prop such as `onDark` can hold one of these. Anything else may be a function.
const notFunctions = [
  "Literal",
  "TemplateLiteral",
  "ObjectExpression",
  "ArrayExpression",
  "UnaryExpression",
  "BinaryExpression",
]

/** React can't send a function to the browser, so say so before it tries. */
function checkHandlers(tree: Root, page: SourcePage) {
  const problems: Problem[] = []
  visit(tree, (node) => {
    if (!isJsx(node)) return

    for (const item of node.attributes) {
      if (item.type !== "mdxJsxAttribute" || !/^on[A-Z]/.test(item.name)) continue

      if (!item.value || typeof item.value === "string") continue

      const [value] = item.value.data?.estree?.body ?? []

      if (value?.type === "ExpressionStatement" && notFunctions.includes(value.expression.type)) continue

      // An element that a plugin adds has no place in the file.
      const at = (item.position ?? node.position)?.start
      problems.push({
        file: page.source ?? page.id,
        ...(at && { line: at.line, column: at.column }),
        message: `<${node.name}> gets a function for \`${item.name}\`, and a page can't send functions to the browser. Move it into a component file that starts with "use client", and use that component here`,
      })
    }
  })

  if (problems.length) throw new DocpineError(problems)
}

/** Imports the components a page uses, and reports the ones that don't exist. */
function addImports(
  tree: Root,
  page: SourcePage,
  extra: Map<string, string>,
  components: Map<string, string>
): Problem[] {
  const used = new Map<string, { line: number; column: number } | undefined>()
  const own = ownNames(tree)
  visit(tree, (node) => {
    const names: string[] = []

    if (node.type === "mdxjsEsm" || node.type === "mdxFlowExpression" || node.type === "mdxTextExpression")
      names.push(...componentsIn(node.data?.estree))

    if (isJsx(node)) {
      if (node.name && /^[A-Z]/.test(node.name)) names.push(node.name.split(".")[0]!)

      for (const item of node.attributes) {
        const code = item.type === "mdxJsxExpressionAttribute" || typeof item.value === "string" ? item : item.value
        names.push(...componentsIn(code?.data && "estree" in code.data ? code.data.estree : undefined))
      }
    }

    for (const name of names) if (!used.has(name)) used.set(name, node.position?.start)
  })

  const problems: Problem[] = []
  const imports: RootContent[] = []

  // A preview with controls is passed as a prop, so it isn't a tag in the page.
  for (const name of extra.keys()) used.set(name, undefined)

  for (const [name, at] of used) {
    if (own.has(name)) continue

    const source = extra.get(name) ?? components.get(name)

    if (source) imports.push(importNode(name, source))
    else
      problems.push({
        file: page.source ?? page.id,
        ...(at && { line: at.line, column: at.column }),
        message: `<${name}> isn't a component. Import it in this page, or add it to \`components\` in docpine.config.ts`,
      })
  }

  tree.children.unshift(...imports)

  return problems
}

/** Lets wide tables scroll, and gives headings a link to themselves. */
function finishHtml(tree: HastRoot) {
  visit(tree, "element", (node, index, parent) => {
    if (node.tagName === "table" && parent) {
      const wrapper: Element = {
        type: "element",
        tagName: "div",
        properties: { className: ["table-scroll"], tabIndex: 0 },
        children: [node],
      }
      ;(parent.children as Element[])[index!] = wrapper

      return SKIP
    }

    if (/^h[2-6]$/.test(node.tagName) && node.properties.id) {
      let linked = false
      visit(node, "element", (child) => {
        if (child.tagName === "a") linked = true
      })

      if (linked) return SKIP

      node.children = [
        {
          type: "element",
          tagName: "a",
          properties: { href: `#${node.properties.id}`, className: ["heading-link"] },
          children: node.children,
        },
      ]

      return SKIP
    }

    return undefined
  })
}
