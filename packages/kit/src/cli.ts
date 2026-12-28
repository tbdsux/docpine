import path from "node:path"
import { parseArgs } from "node:util"

import { DocpineError } from "@docpine/mdx"

import { log } from "./log.js"

const help = `Usage: docpine <command>

  dev            Start the dev server with hot reload
  build          Write the static site to dist/
  preview        Serve the built site locally
  check          Find broken links, bad frontmatter and type errors in code samples
  eject <name>   Copy a UI component into the project to edit
  mcp [folder]   Start a local MCP server for coding agents

Options for dev and preview:
  --port <number>
  --host <name>
`

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: "string", short: "p" },
      host: { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  })
  const [command, ...rest] = positionals

  if (values.version) {
    const { default: pkg } = (await import("../package.json", { with: { type: "json" } })) as {
      default: { version: string }
    }

    return log.info(pkg.version)
  }

  if (values.help || !command) return log.info(help)

  const root = process.cwd()
  const port = values.port === undefined ? undefined : Number(values.port)

  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536))
    throw new Error("--port must be a number from 0 to 65535")

  const options = { ...(port !== undefined && { port }), ...(values.host && { host: values.host }) }

  // React and Vite read this when they load, so it comes before importing them.
  process.env.NODE_ENV ??= command === "dev" ? "development" : "production"

  switch (command) {
    case "dev":
      return (await import("./commands/dev.js")).dev(root, options)
    case "build":
      await (await import("./commands/build.js")).build(root)

      // Vite can leave handles open.
      return process.exit(0)
    case "preview":
      return (await import("./commands/preview.js")).preview(root, options)
    case "check":
      await (await import("./commands/check.js")).check(root)

      return process.exit(0)
    case "eject":
      return (await import("./commands/eject.js")).eject(root, rest[0])
    case "mcp":
      return (await import("./commands/mcp.js")).mcp(path.resolve(root, rest[0] ?? ""))
    default:
      throw new Error(`There is no command "${command}". Run docpine --help to see them all.`)
  }
}

main().catch((error: unknown) => {
  // A mistake in the project needs no stack trace; a bug in Docpine does.
  const known = error instanceof DocpineError || (error instanceof Error && error.constructor === Error)
  log.error(
    known && !process.env.DOCPINE_DEBUG
      ? error.message
      : error instanceof Error
        ? (error.stack ?? error.message)
        : String(error)
  )
  process.exit(1)
})
