import { execFile } from "node:child_process"
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { beforeEach, expect, it } from "vitest"

import pkg from "../package.json" with { type: "json" }

const bin = path.join(import.meta.dirname, "../dist/index.js")
let root: string
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "docpine-create-"))
})

const create = (args: string[], agent = "npm/11") =>
  new Promise<{ code: number; output: string }>((resolve) => {
    execFile(
      process.execPath,
      [bin, ...args],
      { cwd: root, env: { ...process.env, npm_config_user_agent: agent } },
      (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr })
    )
  })

it("fills in the starter's name, title and version", async () => {
  const { code, output } = await create(["My Docs!"], "pnpm/12.0.0 node/v22")
  expect(code).toBe(0)
  expect(output).toContain("Created My Docs in ")
  expect(output).toContain('  cd "My Docs!"\n  pnpm install\n  pnpm run dev\n')
  const read = (name: string) => readFile(path.join(root, "My Docs!", name), "utf8")
  expect(JSON.parse(await read("package.json"))).toMatchObject({
    name: "my-docs",
    dependencies: { "@docpine/kit": expect.stringContaining(pkg.version) },
  })
  expect(await read("docpine.config.ts")).toContain('title: "My Docs"')
  expect(await read(".gitignore")).toContain("node_modules")

  for (const name of await readdir(path.join(root, "My Docs!"), { recursive: true, withFileTypes: true }))
    if (name.isFile())
      expect(await readFile(path.join(name.parentPath, name.name), "utf8"), name.name).not.toMatch(/\{\{\w+\}\}/)
})

it("uses my-docs without a name, and a folder that only has a repository in it", async () => {
  expect((await create([])).code).toBe(0)
  expect(await readdir(root)).toEqual(["my-docs"])
  await mkdir(path.join(root, "repo/.git"), { recursive: true })
  expect((await create(["repo"])).code).toBe(0)
  expect(await readdir(path.join(root, "repo"))).toContain("docpine.config.ts")
})

it("never writes into a folder that has files", async () => {
  await writeFile(path.join(root, "mine.txt"), "mine")
  const { code, output } = await create(["."])
  expect([code, await readdir(root)]).toEqual([1, ["mine.txt"]])
  expect(output).toContain("already has files in it. Name a new folder.")
})

it("explains itself, and what it doesn't understand", async () => {
  for (const flag of ["--help", "-h"])
    expect(await create([flag])).toMatchObject({ code: 0, output: expect.stringMatching(/^Usage: /) })

  expect(await create(["--yes"])).toMatchObject({ code: 1, output: expect.stringContaining('no option "--yes"') })
  expect(await create(["a", "b"])).toMatchObject({ code: 1, output: expect.stringContaining("Name one folder.") })
  expect(await readdir(root)).toEqual([])
})
