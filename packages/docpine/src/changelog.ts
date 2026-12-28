import { readFile } from "node:fs/promises"
import path from "node:path"

import { humanize, markdownToMdx, parseMarkdown } from "@docpine/core"
import { DocpineError } from "@docpine/mdx"

type Release = {
  tag_name: string
  name: string | null
  body: string | null
  published_at: string | null
  draft: boolean
}

/** The changelog page's text, from Changesets files or GitHub releases. */
export async function changelogText(source: string[] | { github: string }, root: string): Promise<string> {
  const title = "---\ntitle: Changelog\ndescription: What changed in each release.\n---\n\n"

  if (!Array.isArray(source)) return title + markdownToMdx(await releases(source.github))

  const files = await Promise.all(
    source.map(async (file) => {
      const text = await readFile(path.resolve(root, file), "utf8")
      const title = parseMarkdown(text, "md").children.find((node) => node.type === "heading" && node.depth === 1)
      const [start = 0, end = 0] = [title?.position?.start.offset, title?.position?.end.offset]
      const name = text.slice(start, end).replace(/^#\s+/, "")

      return {
        name: name || humanize(path.basename(path.dirname(path.resolve(root, file)))),
        body: (text.slice(0, start) + text.slice(end)).trim(),
      }
    })
  )
  // One file has versions at level two. Several get the package name above them.
  const body =
    files.length === 1 ? files[0]!.body : files.map(({ name, body }) => `## ${name}\n\n${deeper(body)}`).join("\n\n")

  return title + markdownToMdx(body)
}

// Dev and `docpine mcp` load the site again after each change, and GitHub limits requests.
const loaded = new Map<string, Promise<string>>()

function releases(repository: string) {
  let text = loaded.get(repository)

  if (!text) {
    text = readReleases(repository)
    loaded.set(repository, text)
    // A failed request is forgotten, so the next load tries again.
    text.catch(() => loaded.delete(repository))
  }

  return text
}

async function readReleases(repository: string) {
  const token = process.env.GITHUB_TOKEN
  const all: Release[] = []

  for (let page = 1; page; page++) {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`, {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "docpine",
        ...(token && { authorization: `Bearer ${token}` }),
      },
      signal: AbortSignal.timeout(20_000),
    }).catch((error: Error) => fail(repository, error.message))

    if (!response.ok)
      fail(
        repository,
        `GitHub answered ${response.status}${response.status === 403 ? ". Set GITHUB_TOKEN to raise the rate limit" : ""}`
      )

    const list = (await response.json()) as Release[]
    all.push(...list.filter((release) => !release.draft))

    if (list.length < 100) break
  }

  return all
    .map(
      ({ tag_name, name, body, published_at }) =>
        `## ${name || tag_name}\n\n${published_at ? `_${published_at.slice(0, 10)}_\n\n` : ""}${deeper(body ?? "")}`
    )
    .join("\n\n")
}

const fail = (repository: string, message: string): never => {
  throw new DocpineError([
    { file: "docpine.config.ts", message: `can't read the releases of ${repository}: ${message}` },
  ])
}

/** Moves headings under a version, leaving code blocks alone. */
export function deeper(text: string) {
  let fence = ""

  return text
    .split("\n")
    .map((line) => {
      const [, mark, language] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line) ?? []

      // Nothing can follow the marks that end a block.
      if (mark && (!fence || (mark.startsWith(fence) && !language!.trim()))) fence = fence ? "" : mark

      // A single # goes to level three as well, since the version has level two.
      return fence || mark
        ? line
        : line.replace(/^#(?=#{1,4}\s)|^#(?=\s)/, (hash) => (/^#\s/.test(line) ? "###" : `${hash}#`))
    })
    .join("\n")
}
