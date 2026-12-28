import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

import type { PluggableList } from "unified"

import { readFrontmatter } from "./frontmatter.js"
import { outline, readingTime } from "./markdown.js"
import type { Meta, Page, PageKind, Problem, SourcePage } from "./types.js"

export type ContentOptions = {
  /** Folder that paths in messages and `source` are relative to. */
  root: string
  /** The content folder, relative to `root`. */
  dir: string
  /** Goes in front of every URL, such as "/sdk". */
  base?: string
  project?: string
  kind?: PageKind
  /** Loads a `_meta.ts` file and returns its default export. */
  loadMeta: (file: string) => Promise<unknown>
  /** Remark plugins that add syntax. */
  plugins?: PluggableList
  /** Keeps pages marked as drafts. */
  drafts?: boolean
}

export type Content = {
  pages: SourcePage[]
  /** By folder path inside the content folder; "" is the content folder itself. */
  metas: Map<string, Meta & { file: string }>
  /** The paths of drafts that were left out, which a `_meta.ts` can still name. */
  drafts?: string[]
  problems: Problem[]
}

const pageFile = /\.mdx?$/
const metaFile = /^_meta\.[mc]?[jt]s$/

/** Whether a changed file can add, remove or reorder pages. */
export const isMetaFile = (file: string) => metaFile.test(path.basename(file))

export function humanize(name: string) {
  const words = name
    .replace(/^\((.*)\)$/, "$1")
    .replace(/[-_]+/g, " ")
    .trim()

  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** An unlisted page opens from a link, but nothing on the site or in search engines leads to it. */
export const isListed = (page: Page) => page.frontmatter.unlisted !== true

/** `guides/(basics)/install` is `/guides/install`: a folder in parentheses only groups. */
export function pathToUrl(pagePath: string, base = "") {
  const parts = pagePath.split("/").filter((part) => part && !/^\(.*\)$/.test(part))

  if (parts.at(-1) === "index") parts.pop()

  return [base, ...parts].join("/") || "/"
}

/** A slug takes the place of the file's name, or of the whole path when it starts with a slash. */
function withSlug(pagePath: string, slug: unknown) {
  if (typeof slug !== "string") return pagePath

  return slug.startsWith("/") ? slug : [...pagePath.split("/").slice(0, -1), slug].join("/")
}

/** Builds a page record from its text. Generated pages leave `source` out. */
export function createPage(input: {
  path: string
  text: string
  format: "md" | "mdx"
  file: string
  source?: string
  base?: string
  project?: string
  kind?: PageKind
  plugins?: PluggableList
}): { page: SourcePage; problems: Problem[] } {
  const { path: pagePath, format, file, base, source, plugins } = input
  const { project = "default", kind = "doc" } = input
  const { data, body, problems, links } = readFrontmatter(input.text, file, kind)

  let found: ReturnType<typeof outline> = {
    tree: { type: "root", children: [] },
    h1: undefined,
    headings: [],
    ids: [],
    links: [],
  }

  try {
    found = outline(body, format, plugins)
  } catch (error) {
    problems.push(syntaxProblem(error, file))
  }

  const name = pagePath.split("/").at(-1)!
  const folder = pagePath.split("/").at(-2)
  const fallback = humanize(name === "index" ? (folder ?? "Home") : name)
  const depth = data.outline === false ? 0 : typeof data.outline === "number" ? data.outline : 3
  const page: SourcePage = {
    id: project === "default" ? pagePath : `${project}:${pagePath}`,
    url: pathToUrl(withSlug(pagePath, data.slug), base),
    project,
    kind,
    locale: "en",
    version: "latest",
    title: typeof data.title === "string" ? data.title : (found.h1 ?? fallback),
    ...(typeof data.description === "string" && {
      description: data.description,
    }),
    headings: found.headings.filter((heading) => heading.level <= depth),
    ...(kind === "blog" && source && { readingTime: readingTime(found.tree) }),
    ...(source && { source }),
    frontmatter: data,
    path: pagePath,
    body,
    format,
    ids: found.ids,
    links: [...links, ...found.links],
  }

  return { page, problems }
}

/** Turns what the MDX parser throws into a problem. For an unclosed tag, the place is only in its text. */
export function syntaxProblem(error: unknown, file: string): Problem {
  const { reason, message, line, column } = error as {
    reason?: string
    message: string
    line?: number
    column?: number
  }
  const text = reason ?? message
  const [, inText, columnInText] = /\((\d+):(\d+)(?:-\d+:\d+)?\)/.exec(text) ?? []

  return {
    file,
    line: line ?? (inText ? Number(inText) : undefined),
    column: column ?? (columnInText ? Number(columnInText) : undefined),
    message: text,
  }
}

export async function loadContent(options: ContentOptions): Promise<Content> {
  const { root, dir, base, project, kind, loadMeta, plugins } = options
  const folder = path.resolve(root, dir)
  const problems: Problem[] = []
  const metas: Content["metas"] = new Map()
  const drafts: string[] = []

  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error

    problems.push({ file: dir, message: "the content folder doesn't exist" })

    return []
  })
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()

  const show = (file: string) => slash(path.relative(root, file))
  const pages = await Promise.all(
    files.map(async (file) => {
      const relative = slash(path.relative(folder, file))

      if (isMetaFile(file)) {
        const at = path.posix.dirname(relative)
        const first = files.find((other) => isMetaFile(other) && path.dirname(other) === path.dirname(file))!

        if (first !== file) {
          problems.push({
            file: show(file),
            message: `this folder already has ${path.basename(first)}, so remove one of them`,
          })

          return []
        }

        try {
          const meta = checkMeta(await loadMeta(file))
          metas.set(at === "." ? "" : at, { ...meta, file: show(file) })
        } catch (error) {
          problems.push({ file: show(file), message: (error as Error).message })
        }

        return []
      }

      // A leading underscore keeps a file, such as a shared part, out of the site.
      if (!pageFile.test(file) || path.basename(file).startsWith("_")) return []

      const result = createPage({
        path: relative.replace(pageFile, ""),
        text: await readFile(file, "utf8"),
        format: file.endsWith(".md") ? "md" : "mdx",
        file: show(file),
        source: show(file),
        base,
        project,
        kind,
        plugins,
      })

      // Unfinished pages can have problems that shouldn't stop a build.
      if (result.page.frontmatter.draft === true && !options.drafts) {
        drafts.push(result.page.path)

        return []
      }

      problems.push(...result.problems)

      return [result.page]
    })
  )

  return { pages: pages.flat(), metas, drafts, problems }
}

export function checkMeta(value: unknown): Meta {
  const fail = (message: string) => {
    throw new Error(message)
  }

  if (!value || typeof value !== "object") return fail("export an object as the default export") as never

  const { title, collapsed, order, labels, ...rest } = value as Meta

  if (title !== undefined && typeof title !== "string") fail("`title` must be text")

  if (collapsed !== undefined && typeof collapsed !== "boolean") fail("`collapsed` must be true or false")

  const isEntry = (item: unknown) => {
    if (typeof item === "string") return true

    const { title, href } = (item ?? {}) as { title?: unknown; href?: unknown }

    return !!title && typeof title === "string" && (href === undefined || (!!href && typeof href === "string"))
  }

  if (order !== undefined && !(Array.isArray(order) && order.every(isEntry)))
    fail('`order` must be a list of file and folder names, "---" and `{ title, href }` objects')

  if (
    labels !== undefined &&
    (typeof labels !== "object" ||
      !labels ||
      Array.isArray(labels) ||
      !Object.values(labels).every((label) => typeof label === "string"))
  )
    fail("`labels` must be an object of file and folder names, with a text for each")

  const unknown = Object.keys(rest)[0]

  if (unknown) fail(`\`${unknown}\` isn't a field. Use title, collapsed, order or labels`)

  return { title, collapsed, order, labels }
}

export const slash = (file: string) => file.split(path.sep).join("/")

/** Whether a file is somewhere below a folder. */
export const isInside = (folder: string, file: string) => {
  const relative = path.relative(folder, file)

  return !!relative && relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative)
}
