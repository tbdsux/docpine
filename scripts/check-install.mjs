// Goes the whole way a new user does, from the packed files: create a project, install it, check and
// build it, then use the dev server and the built site in a browser. Runs outside this repository, so
// nothing here can stand in for a missing file or dependency.
import { execFile, spawn } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import { chromium } from "@playwright/test"

const run = promisify(execFile)
const root = path.join(import.meta.dirname, "..")
const packs = path.join(root, ".packs")
const pack = (name) => path.join(packs, `${name}.tgz`)
const wanted = process.argv.slice(2)
// Keep the folder to look at, or to run again without installing.
const kept = process.env.KEEP

const folder = kept ?? (await mkdtemp(path.join(tmpdir(), "docpine-install-")))
await run("tar", ["xzf", pack("create-docpine"), "-C", folder])
const browser = await chromium.launch()

async function check(manager, port) {
  if (wanted.length && !wanted.includes(manager)) return

  const project = path.join(folder, `${manager}-docs`)
  const options = { cwd: project, env: { ...process.env, NODE_ENV: undefined }, maxBuffer: 1e8 }
  await rm(project, { recursive: true, force: true })
  await run(process.execPath, [path.join(folder, "package/dist/index.js"), project], {
    env: { ...process.env, npm_config_user_agent: `${manager}/1` },
  })

  if (manager === "npm")
    await run(
      "npm",
      ["install", "--no-audit", "--no-fund", ...["docpine-kit", "docpine-core", "docpine-mdx", "docpine-ui"].map(pack)],
      options
    )
  else {
    const file = path.join(project, "package.json")
    const json = JSON.parse(await readFile(file, "utf8"))
    json.dependencies["@docpine/kit"] = `file:${pack("docpine-kit")}`
    await writeFile(file, JSON.stringify(json, null, 2))
    await writeFile(
      path.join(project, "pnpm-workspace.yaml"),
      `overrides:\n${["core", "mdx", "ui"].map((name) => `  '@docpine/${name}': file:${pack(`docpine-${name}`)}\n`).join("")}`
    )
    await run("pnpm", ["install"], options)
  }

  const bin = path.join(project, "node_modules/@docpine/kit/bin/docpine.js")
  await Promise.all([
    run(path.join(project, "node_modules/.bin/tsc"), ["-p", "."], options),
    run(process.execPath, [bin, "check"], options),
  ])
  await run(process.execPath, [bin, "build"], options)

  const visit = async (command, port, use) => {
    const server = spawn(process.execPath, [bin, command, "--port", String(port)], options)
    let output = ""
    server.stdout.on("data", (data) => (output += data))
    server.stderr.on("data", (data) => (output += data))
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(10_000)
    const errors = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()))

    try {
      for (let tries = 0; !/Ready at|Serving/.test(output); tries++) {
        if (tries > 150) throw new Error("the server didn't start")

        await new Promise((resolve) => setTimeout(resolve, 100))
      }

      const url = `http://localhost:${port}`
      await page.goto(`${url}/guides/previews`, { waitUntil: "networkidle" })
      await page.getByRole("button", { name: "Clicks: 0" }).click()
      await page.getByRole("button", { name: "Clicks: 1" }).waitFor()
      // The sidebar is beside the page only when the layout's styles are there.
      const box = await page.getByRole("navigation", { name: "Docs" }).boundingBox()

      if (!box || box.width > 300) throw new Error("the layout has no styles")

      await page.keyboard.press("ControlOrMeta+k")
      await page.getByRole("combobox", { name: "Search docs" }).fill("callouts")
      await page.getByRole("option").first().click()
      await page.getByRole("heading", { name: "Write a page" }).waitFor()
      await use?.(page)

      if (errors.length) throw new Error(errors.join("\n"))
    } catch (error) {
      throw new Error(`${manager} ${command}: ${error.message}\n${output}`)
    } finally {
      await page.close()
      server.kill()
    }
  }

  await Promise.all([
    visit("preview", port),
    visit("dev", port + 1, async (page) => {
      const file = path.join(project, "docs/guides/writing.mdx")
      await writeFile(file, (await readFile(file, "utf8")).replace("## Callouts", "## Callouts, edited"))
      await page.getByRole("heading", { name: "Callouts, edited" }).waitFor()
    }),
  ])
  console.log(`${manager}: created, installed, checked, built, previewed and edited`)
}

try {
  await Promise.all([check("npm", 4500), check("pnpm", 4510)])
} finally {
  await browser.close()

  if (!kept) await rm(folder, { recursive: true, force: true })
}
