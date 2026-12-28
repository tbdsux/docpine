#!/usr/bin/env node
import { cp, mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"

const help = `Usage: npm create docpine@latest [folder]

Starts a new docs site in the folder, which is "my-docs" when you leave it out.`

const template = path.join(import.meta.dirname, "../template")

async function main(args: string[]) {
  if (args.includes("--help") || args.includes("-h")) return console.log(help)

  const option = args.find((arg) => arg.startsWith("-"))

  if (option) throw new Error(`There is no option "${option}".\n\n${help}`)

  if (args.length > 1) throw new Error(`Name one folder.\n\n${help}`)

  const target = path.resolve(args[0] ?? "my-docs")
  const existing = await readdir(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return []

    throw error
  })

  // A new repository has a .git folder, and that's fine.
  if (existing.some((name) => name !== ".git")) throw new Error(`${target} already has files in it. Name a new folder.`)

  await mkdir(target, { recursive: true })
  await cp(template, target, { recursive: true })
  // npm leaves a .gitignore out of packages, so it ships under another name.
  await rename(path.join(target, "_gitignore"), path.join(target, ".gitignore"))

  const name =
    path
      .basename(target)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "docs"
  const { version } = JSON.parse(await readFile(path.join(import.meta.dirname, "../package.json"), "utf8")) as {
    version: string
  }

  for (const file of ["package.json", "docpine.config.ts", "docs/index.mdx"]) {
    const text = await readFile(path.join(target, file), "utf8")
    await writeFile(
      path.join(target, file),
      text.replaceAll("{{name}}", name).replaceAll("{{title}}", title(name)).replaceAll("{{version}}", version)
    )
  }

  const manager = /^(pnpm|yarn|bun)\//.exec(process.env.npm_config_user_agent ?? "")?.[1] ?? "npm"
  const folder = path.relative(process.cwd(), target)
  console.log(
    [
      `Created ${title(name)} in ${target}`,
      "",
      "Next:",
      "",
      ...(folder ? [`  cd ${/\s/.test(folder) ? `"${folder}"` : folder}`] : []),
      `  ${manager} install`,
      `  ${manager} run dev`,
      "",
    ].join("\n")
  )
}

const title = (name: string) =>
  name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")

main(process.argv.slice(2)).catch((error: Error) => {
  console.error(error.message)
  process.exit(1)
})
