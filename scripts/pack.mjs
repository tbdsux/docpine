// Packs every package into .packs/, as npm would get it, so other projects can install it before a release.
import { execFileSync } from "node:child_process"
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs"
import path from "node:path"

const root = path.join(import.meta.dirname, "..")
const output = path.join(root, ".packs")
rmSync(output, { recursive: true, force: true })
mkdirSync(output)

for (const name of readdirSync(path.join(root, "packages")))
  execFileSync("pnpm", ["pack", "--pack-destination", output], {
    cwd: path.join(root, "packages", name),
    stdio: ["ignore", "ignore", "inherit"],
  })

// Without the version, a project can point at a file that stays put.
for (const file of readdirSync(output))
  renameSync(path.join(output, file), path.join(output, file.replace(/-\d[^/]*\.tgz$/, ".tgz")))

console.log(readdirSync(output).join("\n"))
