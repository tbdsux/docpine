import { existsSync } from "node:fs"
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { DocpineError, findSizedImages, sizedImage } from "@docpine/mdx"

import { loadConfig } from "../config.js"
import { isReplaced, redirectPage, siteFiles } from "../files.js"
import { count, log, printProblems } from "../log.js"
import { checkSite, loadSite, type Site } from "../site.js"
import { buildPages } from "../waku/engine.js"

/** Marks a folder as one Docpine wrote, so it's safe to empty. */
const marker = ".docpine"

export async function build(root: string) {
  const started = performance.now()
  const site = await loadSite(await loadConfig(root))
  const problems = await checkSite(site)

  if (problems.length) {
    printProblems(problems)

    throw new Error(`The build stopped: ${count(problems.length, "problem")} to fix.`)
  }

  const output = path.join(root, "dist")
  await checkOutput(output)
  const folder = await buildPages({ site, reload: () => Promise.resolve() })

  const write = async (name: string, text: string | Uint8Array) => {
    const file = path.join(folder, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, text)
  }

  await Promise.all(
    [...siteFiles(site), ...site.files].map(async ([name, text]) =>
      isReplaced(root, name) ? undefined : write(name, await text())
    )
  )
  await Promise.all(
    Object.entries(site.redirects).map(([from, to]) => write(path.join(from, "index.html"), redirectPage(site, to)))
  )
  await writeImages(root, folder, write)
  await write(marker, "")
  await site.compiler.prune()

  await rm(output, { recursive: true, force: true })
  await cp(folder, output, { recursive: true })
  await rm(path.dirname(folder), { recursive: true, force: true })

  for (const url of await missingUrls(site))
    log.warn(`${url} is on the live site but not in this build. Add it to \`redirects\` in docpine.config.ts.`)

  log.done(
    `Built ${count(site.pages.length, "page")} into dist/ in ${((performance.now() - started) / 1000).toFixed(1)}s`
  )
}

/**
 * Makes the smaller images that the built pages ask for.
 * shortcut: makes all of them in every build, keep them in the cache once a site has hundreds.
 */
async function writeImages(root: string, folder: string, write: (name: string, image: Uint8Array) => Promise<void>) {
  const files = (await readdir(folder, { recursive: true })).filter((file) => file.endsWith(".html"))
  const pages = await Promise.all(files.map((file) => readFile(path.join(folder, file), "utf8")))
  await Promise.all(
    [...new Set(pages.flatMap(findSizedImages))].map(async (url) => {
      const image = await sizedImage(root, url)

      if (image) await write(decodeURIComponent(url), image)
    })
  )
}

async function checkOutput(output: string) {
  if (!existsSync(output)) return

  const files = await readdir(output)

  if (files.length && !files.includes(marker))
    throw new DocpineError([
      {
        file: "dist",
        message: "this folder holds files Docpine didn't write. Move them, or delete the folder, and build again",
      },
    ])
}

/** The live site's sitemap shows which pages readers and search engines already know. */
export async function missingUrls({ info, pages, redirects }: Site): Promise<string[]> {
  if (!info.origin) return []

  const address = info.origin + info.base

  try {
    const response = await fetch(`${address}/sitemap.xml`, {
      signal: AbortSignal.timeout(5000),
      headers: { "user-agent": "docpine" },
    })

    if (!response.ok) return []

    const known = new Set([...pages.map((page) => page.url), ...Object.keys(redirects)])
    const live = [...(await response.text()).matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)]
      .map(([, loc]) => loc!.replaceAll("&amp;", "&"))
      .filter((loc) => loc === address || loc.startsWith(`${address}/`))
      .map((loc) => decodeURI(loc.slice(address.length)).replace(/\/$/, "") || "/")

    return [...new Set(live)].filter((url) => !known.has(url))
  } catch {
    // Not deployed yet, or offline. There is nothing to compare with.
    return []
  }
}
