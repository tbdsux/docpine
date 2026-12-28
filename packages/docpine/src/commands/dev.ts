import { readFile } from "node:fs/promises"
import path from "node:path"
import { setTimeout } from "node:timers/promises"

import { loadConfig } from "../config.js"
import { log, printProblems } from "../log.js"
import type { SiteState } from "../plugin.js"
import { loadSite } from "../site.js"
import { startServer } from "../waku/engine.js"

export async function dev(root: string, options: { port?: number; host?: string }) {
  const start = async (port = options.port) => {
    const config = await loadConfig(root)
    const state: SiteState = {
      site: await loadSite(config, undefined, { drafts: true }),
      async reload() {
        const known = new Set(state.site.problems.map((problem) => JSON.stringify(problem)))
        state.site = await loadSite(config, state.site, { drafts: true })
        printProblems(
          state.site.problems.filter((problem) => !known.has(JSON.stringify(problem))),
          log.warn
        )
      },
    }
    // A broken link shouldn't stop someone from writing; the build does that.
    printProblems(state.site.problems, log.warn)
    const server = await startServer(state, { ...options, port })
    log.done(`Ready at ${server.resolvedUrls?.local[0]}`)

    let restarting = false
    const restart = async (file: string) => {
      if (restarting || path.resolve(file) !== config.file) return

      restarting = true
      log.info("The config changed, so the server is starting again.")
      const { port } = server.config.server
      await server.close()
      const read = () => readFile(config.file, "utf8").catch(() => "")

      // A config with a mistake in it is tried again each time it changes. Looking at the file, unlike waiting
      // for its events, works however an editor saves it.
      for (;;) {
        const text = await read()

        try {
          return await start(port)
        } catch (error) {
          log.error((error as Error).message)
        }

        while ((await read()) === text) await setTimeout(200)
      }
    }

    server.watcher.on("change", restart)
  }

  await start()
}
