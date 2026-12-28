import {
  transformerMetaHighlight,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
} from "@shikijs/transformers"
import { createTransformerFactory, rendererRich } from "@shikijs/twoslash/core"
import type { Element, Root } from "hast"
import {
  bundledLanguages,
  bundledThemes,
  codeToHast,
  codeToHtml,
  codeToTokensWithThemes,
  type BundledTheme,
  type CodeToHastOptions,
  type DecorationItem,
  type ShikiTransformer,
} from "shiki"
import { createTwoslasher } from "twoslash"
import ts from "typescript"

/** The names of Shiki themes. */
export type CodeTheme = { light?: string; dark?: string }

export const codeThemes = Object.keys(bundledThemes)

const themesOf = ({ light = "github-light-default", dark = "github-dark-default" }: CodeTheme = {}) =>
  ({ light, dark }) as Record<"light" | "dark", BundledTheme>

// Each part of code in this sample is a word found nowhere else in it.
const sample = '// comment\nconst a = "string", b = 1\nfunction call(): Type {}\nconst c = <tag />'
const parts = {
  comment: "comment",
  keyword: "const",
  string: "string",
  literal: "1",
  function: "call",
  type: "Type",
  tag: "tag",
}

/** The colors that themes give to the parts of code, for the playground's editor, which has a highlighter of its own. */
export async function codeColors(theme: CodeTheme): Promise<Record<string, string>> {
  const tokens = (await codeToTokensWithThemes(sample, { lang: "tsx", themes: themesOf(theme) })).flat()

  return Object.fromEntries(
    Object.entries(parts).map(([part, text]) => {
      const { light, dark } = tokens.find((token) => token.content.includes(text))!.variants

      return [part, `light-dark(${light!.color}, ${dark!.color})`]
    })
  )
}

const names: Record<string, string> = {
  bash: "Shell",
  sh: "Shell",
  css: "CSS",
  go: "Go",
  html: "HTML",
  java: "Java",
  js: "JavaScript",
  json: "JSON",
  jsx: "JavaScript",
  kotlin: "Kotlin",
  md: "Markdown",
  mdx: "MDX",
  php: "PHP",
  py: "Python",
  python: "Python",
  rb: "Ruby",
  ruby: "Ruby",
  rs: "Rust",
  rust: "Rust",
  swift: "Swift",
  toml: "TOML",
  ts: "TypeScript",
  tsx: "TypeScript",
  yaml: "YAML",
  yml: "YAML",
}

/** What a tab for this language says. */
export const languageName = (lang: string) => names[lang] ?? lang

/** `lineNumbers` counts from one, and `lineNumbers=5` from five. */
const transformerLineNumbers: ShikiTransformer = {
  pre(node) {
    const match = /\blineNumbers\b(?:=(\d+))?/.exec(this.options.meta?.__raw ?? "")

    if (!match) return

    this.addClassToHast(node, "line-numbers")

    if (match[1]) node.properties.style = `${String(node.properties.style)};--line-start:${Number(match[1]) - 1}`
  },
}

/** Highlights code and, for `twoslash` blocks, adds the types. */
export function createHighlighter(root: string, theme?: CodeTheme) {
  const themes = themesOf(theme)
  // Everything TypeScript read for the samples, so a changed type refreshes them.
  const files = new Set<string>()
  let twoslash: ShikiTransformer | undefined
  /** What the last sample was checked with. */
  let program: ts.Program | undefined

  const getTwoslash = () => {
    if (twoslash) return twoslash

    const tsModule = {
      ...ts,
      sys: {
        ...ts.sys,
        readFile(file: string, encoding?: string) {
          // TypeScript's own files change only with its version, which is in the cache's key.
          if (!file.includes("/typescript/lib/")) files.add(file)

          return ts.sys.readFile(file, encoding)
        },
      },
      createLanguageService(...options: Parameters<typeof ts.createLanguageService>) {
        const service = ts.createLanguageService(...options)

        // Twoslash empties a sample when it's done with it, so what the sample imports is only known while it asks.
        for (const name of ["getQuickInfoAtPosition", "getSemanticDiagnostics"] as const) {
          const ask = service[name] as (...input: unknown[]) => unknown
          Object.assign(service, {
            [name]: (...input: unknown[]) => {
              program ??= service.getProgram()

              return ask(...input)
            },
          })
        }

        return service
      },
    } as unknown as NonNullable<Parameters<typeof createTwoslasher>[0]>["tsModule"]
    const twoslasher = createTwoslasher({
      tsModule,
      vfsRoot: root,
      compilerOptions: {
        strict: true,
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        jsx: ts.JsxEmit.ReactJSX,
        types: [],
      },
    })
    // Tokens take focus, so the types are there for a keyboard too.
    const token = { hoverToken: { properties: { tabindex: "0" } } }
    twoslash = createTransformerFactory(
      (...input: Parameters<typeof twoslasher>) => {
        program = undefined

        return twoslasher(...input)
      },
      rendererRich({ hast: token, queryRendering: "line" })
    )({
      langs: ["ts", "tsx", "js", "jsx"],
    })

    return twoslash
  }

  const options = (
    lang: string,
    meta: string,
    decorations?: DecorationItem[],
    used?: Set<string>
  ): CodeToHastOptions => ({
    lang: lang in bundledLanguages ? lang : "text",
    themes,
    defaultColor: false,
    meta: { __raw: meta },
    ...(decorations && { decorations }),
    transformers: [
      transformerMetaHighlight(),
      transformerNotationDiff(),
      transformerNotationHighlight(),
      transformerNotationFocus(),
      transformerNotationErrorLevel(),
      transformerLineNumbers,
      ...(/\btwoslash\b/.test(meta)
        ? [
            getTwoslash(),
            {
              // Runs right after Twoslash, before another page's sample can.
              preprocess() {
                for (const { fileName } of program?.getSourceFiles() ?? []) if (files.has(fileName)) used?.add(fileName)
              },
            },
          ]
        : []),
    ],
  })

  return {
    files,
    /** Highlighted code, and the files that a `twoslash` sample got its types from. */
    async html(code: string, lang: string, meta = "") {
      const used = new Set<string>()
      const html = await codeToHtml(code, options(lang, meta, undefined, used) as Parameters<typeof codeToHtml>[1])

      return { html, files: used }
    },
    /** As a tree, with marked ranges the caller can replace. */
    tree: async (code: string, lang: string, decorations: DecorationItem[]) => {
      const tree = (await codeToHast(code, options(lang, "", decorations) as Parameters<typeof codeToHast>[1])) as Root

      return tree.children[0] as Element
    },
    /** Forgets the types read so far, after a file changed. */
    reset() {
      twoslash = undefined
      files.clear()
    },
  }
}

export type Highlighter = ReturnType<typeof createHighlighter>
