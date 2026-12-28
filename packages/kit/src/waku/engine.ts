// Everything that depends on Waku is in this folder, so the engine can change
// without touching the rest. The `unstable_` names are why the version is pinned.
import { createHash } from "node:crypto"
import { existsSync, readdirSync } from "node:fs"
import { readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { slash } from "@docpine/core"
import tailwindcss from "@tailwindcss/vite"
import { createBuilder, createServer, type Plugin } from "vite"
import { crawlFrameworkPkgs } from "vitefu"
import { unstable_combinedPlugins as combinedPlugins, unstable_resolveConfig as resolveWaku } from "waku/vite-plugins"

import type { ResolvedConfig } from "../config.js"
import { docpinePlugin, type SiteState } from "../plugin.js"

const buildFolder = "node_modules/.docpine/build"
const entry = (name: string) => fileURLToPath(new URL(name, import.meta.url))

function plugins(state: SiteState) {
  return [
    combinedPlugins(
      resolveWaku({
        basePath: `${state.site.config.base}/`,
        distDir: buildFolder,
        // Docpine's entries replace Waku's folders, so these only have to not exist.
        srcDir: "node_modules/.docpine/src",
        privateDir: "node_modules/.docpine/private",
        unstable_adapter: entry("./adapter.js"),
        vite: { plugins: [docpinePlugin(state), entries, tailwindcss()] },
      })
    ),
    dependencies(state.site.config),
  ]
}

/** Stands in for the Waku plugin of the same name, which reads the entries from the project. */
const entries: Plugin = {
  name: "waku:vite-plugins:app-entries",
  resolveId(source) {
    if (source === "virtual:vite-rsc-waku/server-entry") return `\0${source}`

    if (source === "virtual:vite-rsc-waku/client-entry") return entry("./entry.client.js")

    return undefined
  },
  load(id) {
    if (id !== "\0virtual:vite-rsc-waku/server-entry") return undefined

    return `export { default } from ${JSON.stringify(entry("./entry.server.js"))}\nif (import.meta.hot) import.meta.hot.accept()`
  },
}

/** A project installs only `@docpine/kit`, so Vite has to find Waku and React through it. */
const dependencies = (site: ResolvedConfig): Plugin => ({
  name: "docpine:dependencies",
  async configEnvironment(name, config, { command }) {
    const through = (id: string) => (id.startsWith("@docpine/kit >") ? id : `@docpine/kit > ${id}`)
    config.optimizeDeps ??= {}
    config.optimizeDeps.include = config.optimizeDeps.include?.map(through)
    config.optimizeDeps.exclude = [
      ...(config.optimizeDeps.exclude ?? []),
      "@docpine/kit",
      "@docpine/ui",
      "@docpine/core",
    ]

    if (name === "client") {
      // Vite starts from the pages, which it can't read as MDX. Without this it finds a
      // preview's packages only when the page opens, and has to load the page twice.
      config.optimizeDeps.entries = [
        "**/*.{tsx,jsx}",
        // Vite ignores node_modules in this project only, so name the folders next to it.
        ...neighbors(site).flatMap((folder) =>
          readdirSync(folder, { withFileTypes: true })
            .filter((item) => item.isDirectory() && !/^(\..*|node_modules|dist)$/.test(item.name))
            .map((item) => `${slash(path.relative(site.root, path.join(folder, item.name)))}/**/*.{tsx,jsx}`)
        ),
      ]
      // Loaded on demand, so Vite wouldn't find them until a reader opens the dialog.
      config.optimizeDeps.include = [
        ...(config.optimizeDeps.include ?? []),
        "@docpine/kit > react",
        "@docpine/kit > react/jsx-runtime",
        "@docpine/kit > react/jsx-dev-runtime",
        "@docpine/kit > react-dom",
        "@docpine/kit > @docpine/ui > sucrase",
        "@docpine/kit > @docpine/ui > codemirror",
        "@docpine/kit > @docpine/ui > @codemirror/lang-javascript",
        "@docpine/kit > @docpine/ui > @codemirror/language",
        "@docpine/kit > @docpine/ui > @lezer/highlight",
        "@docpine/kit > @docpine/core > minisearch",
      ]
    }

    const external = config.resolve?.noExternal

    if (command === "build" || external === true) return { resolve: { noExternal: true } }

    return {
      resolve: {
        noExternal: [
          ...[external ?? []].flat(),
          "@docpine/kit",
          "@docpine/ui",
          "@docpine/core",
          ...(await neighborPackages(site)),
        ],
      },
    }
  },
})

/** The other packages of a monorepo whose files this site shows, such as the previews of a UI package. */
function neighbors({ root, previews, components, alias }: ResolvedConfig) {
  const owner = (file: string) => {
    let folder = file

    while (!existsSync(path.join(folder, "package.json"))) {
      if (folder === path.dirname(folder)) return root

      folder = path.dirname(folder)
    }

    return folder
  }

  const folders = new Set([...previews, ...Object.values(components), ...Object.values(alias)].map(owner))
  folders.delete(root)

  return [...folders]
}

/** What those packages install that uses React has to go through Vite, or it brings a second copy of React. */
async function neighborPackages(site: ResolvedConfig) {
  const found = await Promise.all(
    neighbors(site).map((folder) =>
      crawlFrameworkPkgs({
        root: folder,
        isBuild: false,
        isFrameworkPkgByJson: ({ name, dependencies = {}, peerDependencies = {} }) =>
          name !== "react-dom" && ("react" in (dependencies as object) || "react" in (peerDependencies as object)),
      })
    )
  )

  return found.flatMap((result) => result.ssr.noExternal as string[])
}

export async function startServer(state: SiteState, { port, host }: { port?: number; host?: string }) {
  const server = await createServer({
    configFile: false,
    root: state.site.config.root,
    plugins: plugins(state),
    server: { port: port ?? 3000, strictPort: port !== undefined, host },
  })
  await server.listen()

  return server
}

/** Renders the site and returns the folder that holds it. */
export async function buildPages(state: SiteState) {
  const { root } = state.site.config
  await rm(path.join(root, buildFolder), { recursive: true, force: true })
  const builder = await createBuilder({ configFile: false, root, logLevel: "warn", plugins: plugins(state) })
  await builder.buildApp().catch((error: unknown) => {
    // Waku wraps what React threw, once for each page that uses the broken part.
    if (!(error instanceof AggregateError)) throw error

    const messages = new Set((error.errors as unknown[]).map((item) => explain(item, root)))

    throw new Error([...messages].join("\n\n"))
  })
  const folder = path.join(root, buildFolder, "public")
  await sharePrefetchList(folder, state.site.config.base)

  return folder
}

/**
 * Waku writes the scripts that every page needs into every page, so pages grow with
 * the site. In a file of its own, the list is loaded once.
 */
async function sharePrefetchList(folder: string, base: string) {
  const list = /\nglobalThis\.__WAKU_ROUTER_PREFETCH__ = [\s\S]*?\n};\n/
  const files = (await readdir(folder, { recursive: true })).filter((file) => file.endsWith(".html"))
  // Every page has the same list, so it's written once at the end.
  const assets = new Map<string, string>()
  await Promise.all(
    files.map(async (name) => {
      const file = path.join(folder, name)
      const html = await readFile(file, "utf8")
      const code = list.exec(html)?.[0]

      if (!code) return

      const asset = `assets/pages-${createHash("sha256").update(code).digest("hex").slice(0, 8)}.js`
      assets.set(asset, code.trim())
      // A function, because `$` in the page means something in a replacement string.
      await writeFile(
        file,
        html.replace(list, () => "").replace("</head>", () => `<script async src="${base}/${asset}"></script></head>`)
      )
    })
  )
  await Promise.all([...assets].map(([asset, code]) => writeFile(path.join(folder, asset), code)))
}

/** Puts React's errors about the server and the browser in terms of the author's files. */
function explain(error: unknown, root: string) {
  if (!(error instanceof Error)) return String(error)

  const [message = "", ...where] = error.message.split("\n")
  const stack = error.stack ?? ""
  // Built files are named after the page or component they came from.
  const [, chunk] = /\/assets\/([^/\s]+?)-[\w-]{8}\.js/.exec(stack) ?? []
  const at = chunk ? `While rendering ${chunk}: ` : ""

  if (/Functions cannot be passed directly to Client Components|Event handlers cannot be passed/.test(message))
    return `${at}a component got a function that can't be sent to the browser.\n${where.join("\n")}\nMove the function, and the component that uses it, into a file that starts with "use client".`

  return process.env.DOCPINE_DEBUG ? `${at}${stack}` : `${at}${error.message}`.replaceAll(`${root}/`, "")
}
