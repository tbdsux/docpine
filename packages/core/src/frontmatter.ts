import { isMap, isScalar, LineCounter, parseDocument } from "yaml"

import type { Link, PageKind, Problem } from "./types.js"

const isText = (value: unknown): value is string => typeof value === "string" && !!value.trim()
const text = (value: unknown) => (isText(value) ? undefined : "must be text")
const flag = (value: unknown) => (typeof value === "boolean" ? undefined : "must be true or false")
const page = (value: unknown) =>
  value === false || (isText(value) && !/^([a-z][a-z\d+.-]*:|\/\/)/i.test(value))
    ? undefined
    : 'must be false, or a link to a page, such as "./install.mdx"'

const isTag = (value: unknown) => {
  const [[name, attributes] = [], ...rest] = Object.entries(value ?? {})

  if (rest.length || !attributes || typeof attributes !== "object" || Array.isArray(attributes)) return false

  return (
    name === "jsonLd" ||
    ((name === "meta" || name === "link") && Object.values(attributes).every((item) => typeof item === "string"))
  )
}

const checks: Record<string, (value: unknown) => string | undefined> = {
  title: text,
  description: text,
  badge: text,
  author: (value) => {
    const names = [value].flat()

    return names.length && names.every(isText) ? undefined : "must be text, or a list of names"
  },
  // A tag's page is named after its letters and numbers.
  tags: (value) =>
    Array.isArray(value) && value.every((tag) => isText(tag) && /[\p{L}\p{N}]/u.test(tag))
      ? undefined
      : "must be a list of text",
  draft: flag,
  unlisted: flag,
  sidebar: flag,
  outline: (value) =>
    value === false || [2, 3, 4, 5, 6].includes(value as number)
      ? undefined
      : "must be false, or the deepest heading level to list, from 2 to 6",
  previous: page,
  next: page,
  slug: (value) =>
    typeof value === "string" && /^(\/|\/?[^\s/?#%.(][^\s/?#%]*(\/[^\s/?#%.(][^\s/?#%]*)*)$/.test(value)
      ? undefined
      : 'must be a name such as "install", or a path such as "/start/install"',
  head: (value) =>
    Array.isArray(value) && value.every(isTag)
      ? undefined
      : 'must be a list of `meta` and `link` tags whose values are text, or `jsonLd` data, such as `- meta: { name: author, content: "Ada" }`',
  image: (value) =>
    typeof value === "string" && /^(\/(?!\/)|https?:\/\/)/.test(value)
      ? undefined
      : 'must be a file in public/, such as "/share.png", or a full address',
  layout: (value) => (value === "docs" || value === "page" ? undefined : 'must be "docs" or "page"'),
  date: (value) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value))
      ? undefined
      : "must be a date such as 2026-01-31",
}

/** Splits a file into its frontmatter and body. Line numbers in the body still match the file. */
export function readFrontmatter(source: string, file: string, kind: PageKind) {
  const problems: Problem[] = []
  const links: Link[] = []
  const match = /^---[ \t]*\r?\n([\s\S]*?)(?:^---[ \t]*(?:\r?\n|$))/m.exec(source)

  // The regex allows a later line to start a block, which is a thematic break.
  if (!match || match.index !== 0) {
    if (kind === "blog")
      problems.push({
        file,
        line: 1,
        message: "a blog post needs a `date` in its frontmatter",
      })

    return { data: {}, body: source, problems, links }
  }

  const lines = new LineCounter()
  const doc = parseDocument(match[1]!, { lineCounter: lines })
  // The block starts on line 2, after the opening dashes.
  const at = (offset: number) => {
    const { line, col } = lines.linePos(offset)

    return { line: line + 1, column: col }
  }

  for (const error of doc.errors)
    problems.push({
      file,
      ...at(error.pos[0]),
      message: `frontmatter isn't valid YAML: ${error.message.split("\n")[0]!.replace(/ at line \d+, column \d+:?$/, "")}`,
    })

  const body = "\n".repeat(match[0].split("\n").length - 1) + source.slice(match[0].length)

  if (problems.length) return { data: {}, body, problems, links }

  if (doc.contents && !isMap(doc.contents)) {
    problems.push({
      file,
      line: 2,
      message: "frontmatter must be `name: value` pairs",
    })

    return { data: {}, body, problems, links }
  }

  const data = (doc.toJS() ?? {}) as Record<string, unknown>

  const hasDate = "date" in data

  for (const pair of isMap(doc.contents) ? doc.contents.items : []) {
    const key = isScalar(pair.key) ? String(pair.key.value) : ""
    const problem = Object.hasOwn(checks, key) && checks[key]!(data[key])
    const place = at(isScalar(pair.key) ? (pair.key.range?.[0] ?? 0) : 0)

    if (problem) {
      problems.push({ file, ...place, message: `frontmatter \`${key}\` ${problem}` })
      // The dev server goes on with the page, and code that uses the value can count on its type.
      delete data[key]
    }
    // Checked with the page's links, which find a file that isn't there.
    else if (key === "image" || ((key === "previous" || key === "next") && data[key]))
      links.push({ href: String(data[key]), ...place })
  }

  if (kind === "blog" && !hasDate)
    problems.push({
      file,
      line: 1,
      message: "a blog post needs a `date` in its frontmatter",
    })

  return { data, body, problems, links }
}
