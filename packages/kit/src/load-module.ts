import path from "node:path"

import { runnerImport } from "vite"

/** Runs a TypeScript file from the project and returns its default export. */
export async function loadModule(file: string): Promise<unknown> {
  const { module } = await runnerImport<{ default?: unknown }>(file, {
    root: path.dirname(file),
    logLevel: "error",
  })

  return module.default
}
