import { execFile } from "node:child_process"
import { cp, rm } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"

import { serveFolder } from "../../packages/docpine/dist/commands/preview.js"
import { repo, sites } from "./sites.ts"

const run = promisify(execFile)

/** Builds each site from a copy, then serves them until the tests end. */
export default async function setup() {
  const servers = await Promise.all(
    Object.entries(sites).map(async ([name, { fixture, port, base }]) => {
      const folder = path.join(repo, `test/fixtures/.site-${name}`)
      await rm(folder, { recursive: true, force: true })
      await cp(path.join(repo, "test/fixtures", fixture), folder, {
        recursive: true,
        verbatimSymlinks: true,
        filter: (source) => !/\/(dist|node_modules\/\.(cache|docpine|vite))$/.test(source),
      })
      await run(process.execPath, [path.join(repo, "packages/docpine/bin/docpine.js"), "build"], {
        cwd: folder,
        env: {
          ...process.env,
          NODE_ENV: undefined,
          ...(fixture === "basic" && { TEST_SITE: `https://longshore.example.com${base}` }),
        },
      })
      const server = serveFolder(path.join(folder, "dist"), base)
      await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, resolve))

      return server
    })
  )

  return () => servers.forEach((server) => server.close())
}
