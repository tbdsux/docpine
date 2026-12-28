import { execFile, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import path from "node:path"

import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { afterAll, describe, expect, it } from "vitest"

const repo = path.resolve(import.meta.dirname, "../../..")
const bin = path.join(repo, "packages/kit/bin/docpine.js")
const made: string[] = []
afterAll(() => Promise.all(made.map((folder) => rm(folder, { recursive: true, force: true }))))

/** A copy of a test site next to it, so its linked packages still resolve. */
async function copy(name: string, from = "basic") {
  const folder = path.join(repo, `test/fixtures/.cli-${name}`)
  await rm(folder, { recursive: true, force: true })
  await cp(path.join(repo, "test/fixtures", from), folder, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (source) => !/\/(dist|node_modules\/\.(cache|docpine|vite))$/.test(source),
  })
  made.push(folder)

  return folder
}

const docpine = (cwd: string, ...args: string[]) =>
  new Promise<{ code: number; output: string }>((resolve) => {
    const env = { ...process.env, NO_COLOR: "1", NODE_ENV: "" }
    execFile(process.execPath, [bin, ...args], { cwd, env: { ...env, NODE_ENV: undefined } }, (error, stdout, stderr) =>
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: stdout + stderr })
    )
  })

describe.concurrent("docpine", { timeout: 60_000 }, () => {
  it("fails a check, and a build, with the file and line of each problem", async () => {
    const root = await copy("broken")
    await writeFile(
      path.join(root, "docs/bad.mdx"),
      "---\ntitle: 3\n---\n\n[gone](/nowhere)\n\n```ts twoslash\nconst a: string = 1\n```\n\n<Nope />\n"
    )
    await writeFile(path.join(root, "docs/guides/_meta.ts"), 'export default { order: ["gone"] }\n')

    for (const command of ["check", "build"]) {
      const { code, output } = await docpine(root, command)
      expect(code, command).toBe(1)

      for (const line of [
        "docs/bad.mdx:2:1 - frontmatter `title` must be text",
        'docs/bad.mdx:5:1 - broken link "/nowhere": no page or file at /nowhere',
        "docs/bad.mdx:8:1 - type error in the code sample: Type 'number' is not assignable to type 'string'. (TS2322)",
        "docs/bad.mdx:11:1 - <Nope> isn't a component.",
        `docs/guides/_meta.ts - "gone" isn't a page or folder in guides`,
        "5 problems to fix.",
      ])
        expect(output, command).toContain(line)
    }

    expect(existsSync(path.join(root, "dist"))).toBe(false)
  })

  it("names the file and the fix when a server component uses the browser", async () => {
    const root = await copy("hooks")
    await writeFile(
      path.join(root, "components/greeting.tsx"),
      'import { useState } from "react"\n\nexport function Greeting() {\n  const [a] = useState(1)\n  return <p>{a}</p>\n}\n'
    )
    const { code, output } = await docpine(root, "build")
    expect(code).toBe(1)
    expect(output).toContain(
      'components/greeting.tsx:1:10 - `useState` only works in the browser. Add "use client" as the first line of this file'
    )
  })

  it("never empties a dist folder it didn't write", async () => {
    const root = await copy("dist")
    await mkdir(path.join(root, "dist"))
    await writeFile(path.join(root, "dist/index.js"), "the library")
    const { code, output } = await docpine(root, "build")
    expect(code).toBe(1)
    expect(output).toContain("holds files Docpine didn't write")
    expect(await readFile(path.join(root, "dist/index.js"), "utf8")).toBe("the library")
  })

  it("ejects a component that then replaces the built-in one", async () => {
    const root = await copy("eject")
    const { output } = await docpine(root, "eject", "code-tabs")
    expect(output).toContain("Copied CodeTabs to components/code-tabs.tsx")
    expect(output).toContain("Added it to `components` in docpine.config.ts")
    const file = path.join(root, "components/code-tabs.tsx")
    await writeFile(file, (await readFile(file, "utf8")).replace("className={`tabs ", "data-mine className={`tabs "))

    for (const [name, packages] of [
      ["Sidebar", "@docpine/ui"],
      ["PreviewSlot", "@docpine/ui and @docpine/core"],
      ["Playground", "@docpine/ui"],
    ]) {
      const { code, output } = await docpine(root, "eject", name!)
      expect(code, name).toBe(0)
      expect(output, name).toContain(`It uses parts of ${packages}. Install`)
    }

    // Imports stay on top, whatever is in their address.
    const font = 'url("https://fonts.example.com/css2?family=Inter:wght@400;700&display=swap")'
    const theme = path.join(root, "theme.css")
    await writeFile(theme, `@charset "utf-8";\n@import ${font};\n${await readFile(theme, "utf8")}`)
    // The project can write its own llms.txt, but not the search index that the site reads.
    await mkdir(path.join(root, "public"), { recursive: true })

    for (const name of ["llms.txt", "search.json"]) await writeFile(path.join(root, "public", name), "mine")

    const built = await docpine(root, "build")
    expect(built.output).toContain("Built 12 pages")
    const assets = await readdir(path.join(root, "dist/assets"))
    const css = (
      await Promise.all(
        assets
          .filter((name) => name.endsWith(".css"))
          .map((name) => readFile(path.join(root, "dist/assets", name), "utf8"))
      )
    ).find((text) => text.includes("fonts.example.com"))!
    expect(css).toMatch(
      /^(?:\/\*[\s\S]*?\*\/|\s|@layer [\w, ]+;)*@import\s*(?:url\()?"https:\/\/fonts\.example\.com\/css2\?family=Inter:wght@400;700&display=swap"/
    )
    expect(css).toContain("--primary")
    expect(await readFile(path.join(root, "dist/llms.txt"), "utf8")).toBe("mine")
    expect(await readFile(path.join(root, "dist/search.json"), "utf8")).toMatch(/^\[/)
    const html = await readFile(path.join(root, "dist/guides/install/index.html"), "utf8")
    expect(html).toContain("data-mine")
    // The panels still know which tab is open, so they share the package's context.
    expect(html).toMatch(/data-active="true"[\s\S]*data-active="false"/)
    expect((await docpine(root, "eject", "CodeTabs")).output).toContain("CodeTabs is already replaced")
    expect((await docpine(root, "eject", "Nope")).output).toContain('There is no component "Nope"')
  })

  it("serves the docs to an agent over stdio", async ({ expect }) => {
    const root = await copy("mcp")
    const client = new Client({ name: "test", version: "1" })
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [bin, "mcp", path.basename(root)],
        cwd: path.dirname(root),
      })
    )
    const call = async (name: string, args: Record<string, unknown>) =>
      ((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0]!.text
    const found = await call("search_docs", { query: "retry failed part" })
    const url = found.split("\n")[1]!
    expect(url).toMatch(/^\/(api\/UploadOptions|guides\/install)/)
    expect(await call("read_page", { url })).toContain("How many times to retry a failed part.")
    // The files are read again after two seconds, types included.
    const source = path.join(root, "src/index.ts")
    await writeFile(
      source,
      (await readFile(source, "utf8")).replace("How many times to retry a failed part.", "Tries.")
    )
    await expect
      .poll(() => call("read_page", { url: "/api/UploadOptions" }), { timeout: 15_000, interval: 500 })
      .toContain("Tries.")
    await client.close()
  })

  it("keeps the dev server waiting until the config is right again, and answers at its base path", async ({
    expect,
  }) => {
    const root = await copy("dev")
    // Something else has the usual port, so the server takes another one, and has to come back to it.
    const other = createServer((_request, response) => response.end("other"))
    await new Promise<void>((resolve) =>
      other.once("error", () => resolve()).listen(3000, "localhost", () => resolve())
    )
    const env = { ...process.env, NO_COLOR: "1", NODE_ENV: undefined, TEST_SITE: "https://a.dev/docs" }
    const file = path.join(root, "docpine.config.ts")
    const good = await readFile(file, "utf8")
    const child = spawn(process.execPath, [bin, "dev"], { cwd: root, env })
    let output = ""
    child.stdout.on("data", (data) => (output += data))
    child.stderr.on("data", (data) => (output += data))
    const count = (text: string) => output.split(text).length - 1

    try {
      await expect.poll(() => count("Ready at"), { timeout: 20_000 }).toBe(1)
      const [, address] = /Ready at (http:\/\/\S+)/.exec(output)!
      const { origin } = new URL(address!)
      const get = (at: string) => fetch(origin + at, { redirect: "manual" })
      const bare = await get("/docs?a=1")
      expect([bare.status, bare.headers.get("location")]).toEqual([302, "/docs/?a=1"])
      expect((await get("/docs/")).status).toBe(200)
      expect((await get("/docs/assets/images/logo.png/0.webp")).status).toBe(404)

      for (const [index, name] of ["titel", "titl", "tite"].entries()) {
        await writeFile(file, good.replace("title:", `${name}:`))
        await expect.poll(() => count("`title` is required"), { timeout: 10_000 }).toBe(index + 1)
      }

      await writeFile(file, good)
      await expect.poll(() => count(`Ready at ${address}`), { timeout: 20_000 }).toBe(2)
      expect((await get("/docs/")).status).toBe(200)
    } finally {
      child.kill()
      other.close()
    }
  })

  it.for([
    ["Markdown", "md", "md"],
    ["MDX", "mdx", "mdx"],
    ["both", "md", "mdx"],
  ])("builds a site that is written in %s", async ([name, first, second], { expect }) => {
    const root = await copy(`pages-${name}`)
    await rm(path.join(root, "docs"), { recursive: true })
    await mkdir(path.join(root, "docs/guides"), { recursive: true })
    await writeFile(
      path.join(root, `docs/index.${first}`),
      `# Start\n\nPress <kbd>X</kbd>.\n\n<a href="./guides/install.${second}#options">Install</a>\n`
    )
    await writeFile(
      path.join(root, `docs/guides/install.${second}`),
      `## Options\n\n[Back](../index.${first})\n\n<details>\n<summary>More</summary>\n\nSome **more**.\n\n</details>\n`
    )
    // The fixture's config leads to pages that aren't in this copy.
    await writeFile(
      path.join(root, "docpine.config.ts"),
      'import { defineConfig } from "@docpine/kit"\n\nexport default defineConfig({ title: "Pages", site: "https://a.dev/docs" })\n'
    )
    const { code, output } = await docpine(root, "build")
    expect(output).toContain("Built 2 pages")
    expect(code).toBe(0)
    const read = (file: string) => readFile(path.join(root, "dist", file), "utf8")
    const start = await read("index.html")
    expect(start).toContain("<kbd>X</kbd>")
    expect(start).toContain('<a href="/docs/guides/install#options">Install</a>')
    const install = await read("guides/install/index.html")
    expect(install).toMatch(
      /<details>\s*<summary>More<\/summary>\s*<p>Some <strong>more<\/strong>\.<\/p>\s*<\/details>/
    )
    expect(install).toContain('<a href="/docs/">Back</a>')
    expect(await read("search.json")).toContain("Press X.")
  })

  it("builds a 100-page site with the right navigation, in reasonable time", async () => {
    const root = await copy("large")
    await rm(path.join(root, "docs"), { recursive: true })
    await mkdir(path.join(root, "docs"), { recursive: true })
    await writeFile(path.join(root, "docs/index.mdx"), "---\ntitle: Start\n---\n\n[First](./section-0/page-0.mdx)\n")

    for (let section = 0; section < 9; section++) {
      const folder = path.join(root, `docs/section-${section}`)
      await mkdir(folder)
      await writeFile(
        path.join(folder, "_meta.ts"),
        `export default { title: "Section ${section}", order: ["page-10"] }\n`
      )

      for (let page = 0; page < 11; page++)
        await writeFile(
          path.join(folder, `page-${page}.mdx`),
          `---\ntitle: Page ${section}.${page}\n---\n\n## One\n\n[Next](../section-${(section + 1) % 9}/page-${page}.mdx#two)\n\n## Two\n\n\`\`\`ts twoslash\nconst page = ${section * 100 + page}\n\`\`\`\n\n<TypeTable file="./src/index.ts" type="UploadOptions" />\n`
        )
    }

    await writeFile(path.join(root, "docpine.config.ts"), 'export default { title: "Large", api: "./src/index.ts" }\n')
    const time = async () => {
      const start = performance.now()
      const { output } = await docpine(root, "build")
      // 1 index, 99 pages, and 7 for the API.
      expect(output).toContain("Built 107 pages")

      return (performance.now() - start) / 1000
    }

    const cold = await time()
    const warm = await time()
    console.log(`100-page site: ${cold.toFixed(1)}s, then ${warm.toFixed(1)}s with the cache`)
    expect(cold).toBeLessThan(45)
    const html = await readFile(path.join(root, "dist/section-3/page-4/index.html"), "utf8")
    const links = [...html.slice(html.indexOf('aria-label="Docs"')).matchAll(/<a href="([^"]+)"/g)].map(
      (match) => match[1]!
    )
    expect(links.slice(0, 13)).toEqual([
      "/",
      "/section-0/page-10",
      ...Array.from({ length: 10 }, (_, page) => `/section-0/page-${page}`),
      "/section-1/page-10",
    ])
    expect(html).toMatch(/<a href="\/section-3\/page-4" aria-current="page"/)
    expect(html).toMatch(/rel="prev"[^>]*>|href="\/section-3\/page-3" rel="prev"/)
  })
})
