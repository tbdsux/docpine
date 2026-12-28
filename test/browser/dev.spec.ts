import { spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { cp, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { expect, repo, test as base } from "./sites.ts"

type Dev = {
  url: string
  edit: (file: string, from: string, to: string) => Promise<void>
  write: (file: string, text: string) => Promise<void>
  remove: (file: string) => Promise<void>
  output: () => string
}

// Each test has its own copy of the site and its own server, so they can run side by side.
const test = base.extend<{ dev: Dev; site: string }>({
  site: ["basic", { option: true }],
  dev: async ({ page, site }, use, info) => {
    const folder = path.join(repo, `test/fixtures/.dev-${info.testId}`)
    await cp(path.join(repo, "test/fixtures", site), folder, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (source) => !/\/(dist|node_modules\/\.(cache|docpine|vite))$/.test(source),
    })
    let output = ""
    const child: ChildProcess = spawn(
      process.execPath,
      [path.join(repo, "packages/docpine/bin/docpine.js"), "dev", "--port", String(4400 + info.parallelIndex)],
      {
        cwd: folder,
        env: { ...process.env, NODE_ENV: undefined },
      }
    )
    child.stdout!.on("data", (data) => (output += data))
    child.stderr!.on("data", (data) => (output += data))
    await expect.poll(() => output, { timeout: 15_000 }).toContain("Ready at")
    const at = (file: string) => path.join(folder, file)
    await use({
      url: `http://localhost:${4400 + info.parallelIndex}`,
      output: () => output,
      write: (file, text) => writeFile(at(file), text),
      remove: (file) => rm(at(file)),
      async edit(file, from, to) {
        const text = await readFile(at(file), "utf8")
        expect(text).toContain(from)
        await writeFile(at(file), text.replace(from, to))
      },
    })
    // The page goes first, or losing its server in the middle of an update counts as an error in it.
    await page.close()

    if (child.exitCode === null) {
      const exit = once(child, "exit")
      child.kill()
      // The next test may get the same port.
      await exit
    }

    if (info.status !== info.expectedStatus) await info.attach("server output", { body: output })

    await rm(folder, { recursive: true, force: true })
  },
})
const plain = test.extend({ quiet: async ({}, use) => use() })
test.setTimeout(45_000)

test("edits to pages, previews and types show without a refresh", async ({ page, dev }) => {
  await page.goto(`${dev.url}/guides/previews`, { waitUntil: "networkidle" })
  await page.evaluate(() => void ((window as unknown as { mark: number }).mark = 1))
  await page.getByRole("button", { name: "Open dialog" }).click()
  await expect(page.getByRole("dialog", { name: "Are you sure?" })).toBeVisible()
  await page.keyboard.press("Escape")
  await dev.edit("docs/guides/previews.mdx", "## Dialog", "## A dialog, edited")
  await expect(page.getByRole("heading", { name: "A dialog, edited" })).toBeVisible()
  await dev.edit("previews/dialog-basic.tsx", "Open dialog", "Open it now")
  await expect(page.getByRole("button", { name: "Open it now" })).toBeVisible()
  await page.getByRole("tab", { name: "Code" }).first().click()
  await expect(page.locator("pre", { hasText: "Open it now" }).first()).toBeVisible()
  await page.getByRole("link", { name: "Install" }).first().click()
  await expect(page.getByText("How many times to retry a failed part.")).toBeVisible()
  await dev.edit("src/index.ts", "How many times to retry a failed part.", "Tries, edited.")
  await expect(page.getByText("Tries, edited.")).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBe(1)
})

test("adding, renaming and deleting pages updates the sidebar", async ({ page, dev }) => {
  await page.goto(`${dev.url}/guides/install`, { waitUntil: "networkidle" })
  const docs = page.getByRole("navigation", { name: "Docs" })
  await dev.write("docs/guides/added.mdx", "---\ntitle: Added page\n---\n\nHello.\n")
  await docs.getByRole("link", { name: "Added page" }).click()
  await expect(page.getByText("Hello.")).toBeVisible()
  await docs.getByRole("link", { name: "Install" }).click()
  await dev.write("docs/guides/renamed.mdx", "---\ntitle: Renamed page\n---\n")
  await dev.remove("docs/guides/added.mdx")
  await expect(docs.getByRole("link", { name: "Renamed page" })).toBeVisible()
  await expect(docs.getByRole("link", { name: "Added page" })).toHaveCount(0)
  await dev.edit("docs/guides/_meta.ts", "Live previews", "Demos")
  await expect(docs.getByRole("link", { name: "Demos" })).toBeVisible()
})

// Restarting the server cuts the open page off, which its console reports.
plain("components, the theme and the config reload, and generated files are served", async ({ page, dev }) => {
  await page.goto(dev.url, { waitUntil: "networkidle" })
  await dev.edit("components/greeting.tsx", "Hello, ", "Good day, ")
  await expect(page.getByText("Good day, reader.")).toBeVisible()
  await dev.edit("theme.css", "oklch(0.45 0.15 250)", "rgb(1, 2, 3)")
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary")))
    .toMatch(/#010203|rgb\(1,? 2,? 3\)/)

  for (const file of ["/search.json", "/llms.txt", "/llms-full.txt", "/sitemap.xml", "/guides/install.md"])
    expect((await page.request.get(dev.url + file)).status(), file).toBe(200)

  await page.goto(`${dev.url}/install`)
  await expect(page).toHaveURL(/\/guides\/install$/)
  expect((await page.goto(`${dev.url}/nope`))!.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible()
  await dev.edit("docpine.config.ts", '"Longshore"', '"Longboat"')
  // The page loads again by itself once the server is back. Opening one here as well would cancel that, or be cancelled.
  await expect(page.getByRole("link", { name: "Longboat" })).toBeVisible({ timeout: 15_000 })
  expect(dev.output().match(/Ready at/g)).toHaveLength(2)
})

// The browser logs the failed request, so this one can't use the check for a quiet console.
plain("a mistake in a page shows where it is, and goes away once fixed", async ({ page, dev }) => {
  await page.goto(`${dev.url}/guides/install`, { waitUntil: "networkidle" })
  await dev.edit("docs/guides/install.mdx", "## Options", "<Oops />\n\n## Options")
  const overlay = page.locator("vite-error-overlay")
  await expect(overlay).toContainText("<Oops> isn't a component")
  await expect(overlay).toContainText("docs/guides/install.mdx:49")
  // A page can also wait for a preview that isn't written yet.
  await dev.edit("docs/guides/install.mdx", "<Oops />", '<Preview name="later" />')
  await expect(overlay).toContainText('no preview "later"')
  await dev.write("previews/later.tsx", "export default () => <p>Here at last</p>\n")
  await expect(page.locator(".preview-frame", { hasText: "Here at last" })).toBeVisible()
  await expect(overlay).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Options" })).toBeVisible()
})

test.describe("a monorepo", () => {
  test.use({ site: "features" })
  test("shows previews from another package, with what that package installs", async ({ page, dev }) => {
    await page.goto(`${dev.url}/docs/cli/commands/deploy`, { waitUntil: "networkidle" })
    await page.getByRole("button", { name: "Star" }).click()
    await expect(page.getByRole("button", { name: "Star" })).toHaveAttribute("aria-pressed", "true")
    await page.getByRole("link", { name: "A framework link" }).click()
    await expect(page.getByRole("heading", { name: "Acme CLI" })).toBeVisible()
    // React runs effects twice in dev, and each page still counts once.
    const calls = () => page.evaluate(() => (window as unknown as { calls: { path: string }[] }).calls)
    await expect.poll(async () => (await calls()).map((call) => call.path)).toEqual(["/cli/commands/deploy", "/cli"])
  })
})

test.describe("writing", () => {
  test.use({ site: "writing" })
  test("drafts are there until they're built, and images come in every size", async ({ page, dev }) => {
    await page.goto(`${dev.url}/docs/draft`, { waitUntil: "networkidle" })
    await expect(page.getByText("for the pangolin")).toBeVisible()
    await expect(page.getByRole("navigation", { name: "Docs" }).getByRole("link", { name: "Draft" })).toBeVisible()

    for (const [name, status] of [
      ["wide.png/640.webp", 200],
      ["small%20one.png/200.webp", 200],
      ["gone.png/640.webp", 404],
      ["..%2f..%2fpackage.json/640.webp", 404],
    ] as const)
      expect((await page.request.get(`${dev.url}/docs/assets/images/${name}`)).status(), name).toBe(status)
  })
})
