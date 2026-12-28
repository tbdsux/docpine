import { existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { createServer } from "node:http"
import path from "node:path"

import { loadConfig } from "../config.js"
import { contentType } from "../content-type.js"
import { log } from "../log.js"

export async function preview(root: string, options: { port?: number; host?: string }) {
  const folder = path.join(root, "dist")

  if (!existsSync(path.join(folder, ".docpine")))
    throw new Error("There is no built site in dist/. Run `docpine build` first.")

  const { base } = await loadConfig(root)
  const server = serveFolder(folder, base)
  const { port = 4000, host = "localhost" } = options
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, host, resolve))
  log.done(`Serving dist/ at http://${host}:${port}${base}/`)
}

/** Serves files the way a plain static host does: folders open their index.html, and 404.html covers the rest. */
export function serveFolder(folder: string, base = "") {
  return createServer(async (request, response) => {
    const send = async (file: string, status = 200) => {
      // Read first: once the status is sent, a file that can't be read has no way to say so.
      const body = await readFile(file)
      response
        .writeHead(status, { "content-type": contentType(file) })
        .end(request.method === "HEAD" ? undefined : body)
    }

    try {
      const url = new URL(request.url ?? "/", "http://localhost")
      const pathname = decodeURIComponent(url.pathname)

      if (base && pathname === base) return void response.writeHead(301, { location: `${base}/${url.search}` }).end()

      const file = path.join(folder, pathname.slice(base.length))
      const inside =
        pathname.startsWith(`${base}/`) &&
        file !== path.join(folder, ".docpine") &&
        (file === folder || file.startsWith(folder + path.sep) || file === `${folder}${path.sep}`)
      const info = inside ? await stat(file).catch(() => undefined) : undefined

      if (info?.isFile()) return await send(file)

      if (info?.isDirectory() && existsSync(path.join(file, "index.html"))) {
        if (pathname.endsWith("/")) return await send(path.join(file, "index.html"))

        return void response.writeHead(301, { location: `${url.pathname}/${url.search}` }).end()
      }

      await send(path.join(folder, "404.html"), 404).catch(() => response.writeHead(404).end())
    } catch {
      response.writeHead(400).end()
    }
  })
}
