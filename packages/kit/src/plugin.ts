import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"

import { createPage, isInside, slash, type SourcePage } from "@docpine/core"
import { checkServerComponent, codeColors, DocpineError, formatProblem, readPreview, sizedImage } from "@docpine/mdx"
import {
  isRunnableDevEnvironment,
  searchForWorkspaceRoot,
  type DevEnvironment,
  type Plugin,
  type ViteDevServer,
} from "vite"

import { componentModule, componentPrefix, emptyModule, uiFile } from "./components.js"
import { contentType } from "./content-type.js"
import { isReplaced, siteFiles } from "./files.js"
import { isContent, markdownUrl, pageContext, publicPage, type Site } from "./site.js"

const sitePath = "virtual:docpine/site"
const pagePath = "virtual:docpine/page/"
const eventsPath = "virtual:docpine/events"
const stylesPath = "virtual:docpine/styles.css"
const stylesName = "docpine.virtual.css"
const playground = "?docpine-playground"
const here = import.meta.filename

export type SiteState = {
  site: Site
  /** Reads the site again, in dev. */
  reload: () => Promise<void>
}

/** Connects the site to Vite: its pages, components and styles as modules. */
export function docpinePlugin(state: SiteState): Plugin {
  const { config } = state.site
  const { root } = config
  // The entry sits next to the theme, so relative paths in the theme still work.
  const styles = slash(path.join(config.theme ? path.dirname(path.resolve(root, config.theme)) : root, stylesName))
  /** Page modules made from each file, such as a preview's source. */
  const users = new Map<string, Set<string>>()

  const findPage = (id: string): SourcePage | undefined => {
    const { pages } = state.site

    return id.startsWith(`\0${pagePath}`)
      ? pages.find((page) => moduleOf(page) === id.slice(1))
      : pages.find((page) => page.source && moduleOf(page) === id)
  }

  const moduleOf = (page: SourcePage) =>
    page.source ? slash(path.resolve(root, page.source)) : `${pagePath}${page.project}/${page.path}.mdx`
  const isOwn = (id: string) => path.isAbsolute(id) && isInside(root, id) && !id.includes("/node_modules/")

  return {
    name: "docpine",
    enforce: "pre",

    config: () => ({
      root,
      publicDir: path.join(root, "public"),
      // `@/components/button` means what the project's tsconfig.json says.
      resolve: {
        tsconfigPaths: true,
        alias: Object.entries(config.alias).map(([name, file]) => ({
          find: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
          replacement: file,
        })),
      },
      server: {
        fs: {
          allow: [
            searchForWorkspaceRoot(root),
            path.dirname(path.dirname(uiFile("@docpine/ui/styles.css"))),
            path.dirname(path.dirname(here)),
          ],
        },
      },
      build: {
        // The first versions with popovers and light-dark().
        cssTarget: ["chrome123", "edge123", "firefox125", "safari17.5"],
        chunkSizeWarningLimit: Infinity,
        // A playground often offers a module that a preview on the page already loaded.
        rolldownOptions: { checks: { ineffectiveDynamicImport: false } },
      },
    }),

    async resolveId(source, importer, options) {
      if (
        source === sitePath ||
        source === eventsPath ||
        source.startsWith(componentPrefix) ||
        source.startsWith(pagePath)
      )
        return `\0${source}`

      if (source === stylesPath) return styles

      // Vite tells a stylesheet from a script by the query, so it has to stay.
      const [name, query] = source.split("?")

      if (name!.endsWith(`/${stylesName}`)) return query ? `${styles}?${query}` : styles

      if (source.endsWith(playground)) {
        // The browser asks for it by its path from the project root.
        const file = source.slice(0, -playground.length)

        return existsSync(file) ? source : path.join(root, source)
      }

      // An ejected component uses these, and only Docpine has them installed.
      if (/^@docpine\/(ui|core)(\/|$)/.test(source)) return uiFile(source)

      // A project doesn't need React in its own package.json, and two copies would break hooks.
      if (/^react(-dom)?($|\/)/.test(source) && importer && importer !== here)
        return this.resolve(source, here, { ...options, skipSelf: true })

      return undefined
    },

    async load(id) {
      if (id === `\0${sitePath}`) return siteModule(state.site, moduleOf)

      if (id === `\0${eventsPath}`) return eventsModule(state.site)

      if (id.startsWith(`\0${componentPrefix}`)) {
        const name = id.slice(componentPrefix.length + 1)
        const off =
          (name === "Feedback" && !config.feedback) ||
          (name === "AskAi" && !config.ask) ||
          (name === "Banner" && !config.banner)

        return off ? emptyModule : componentModule(name, config.components)
      }

      if (id.split("?")[0] === styles) return stylesModule(this, config)

      if (id.endsWith(playground)) return playgroundModule(id.slice(0, -playground.length))

      if (!/\.mdx?$/.test(id)) return undefined

      let page = findPage(id)

      if (!page) {
        if (!isOwn(id)) return undefined

        // A part that pages import, such as `_shared.mdx`.
        const file = slash(path.relative(root, id))
        const made = createPage({
          path: file.replace(/\.mdx?$/, ""),
          text: await readFile(id, "utf8"),
          format: id.endsWith(".md") ? "md" : "mdx",
          file,
          source: file,
          plugins: state.site.compiler.pluginsOf({ source: file }),
        })

        if (made.problems.length) this.error(new DocpineError(made.problems))

        page = made.page
      }

      try {
        const { value, deps } = await state.site.compile(page)

        // The page may not use what it did before.
        for (const pages of users.values()) pages.delete(id)

        for (const dep of deps) {
          this.addWatchFile(dep)
          // Vite names changed files with forward slashes on every system.
          const key = slash(dep)

          if (!users.has(key)) users.set(key, new Set())

          users.get(key)!.add(id)
        }

        return { code: value, map: null }
      } catch (error) {
        if (!(error instanceof DocpineError)) throw error

        const [first] = error.problems

        // Vite's overlay shows the file and line it's given.
        return this.error({
          message: error.message,
          ...(first?.line && {
            loc: { file: path.resolve(root, first.file), line: first.line, column: first.column ?? 1 },
          }),
        })
      }
    },

    transform(code, id) {
      const [file = ""] = id.split("?")

      if (!/\.[jt]sx$/.test(file) || id.endsWith(playground)) return undefined

      const isPreview = config.previews.some((folder) => isInside(folder, file))

      if (!isPreview && !isOwn(file)) return undefined

      if (/^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(code)) return undefined

      // Previews run in the browser, so demos don't each have to say so. An async one can only run on the server.
      if (isPreview && !/\bexport\s+default\s+async\b/.test(code)) return { code: `"use client";${code}`, map: null }

      if (this.environment.name !== "rsc") return undefined

      const problems = checkServerComponent(code, slash(path.relative(root, file)))

      if (problems.length)
        this.error({
          message: problems.map(formatProblem).join("\n"),
          loc: { file, line: problems[0]!.line!, column: problems[0]!.column! },
        })

      return undefined
    },

    configureServer(server) {
      watchOutside(server, state.site)
      let known = state.site
      const filesOf = (site: Site) => new Map([...siteFiles(site), ...site.files])
      let files = filesOf(known)
      server.middlewares.use(async (request, response, next) => {
        let url: string

        try {
          url = decodeURI((request.originalUrl ?? "/").split("?")[0]!)
        } catch {
          return next()
        }

        const { site } = state
        const { base } = site.info

        if (base && url === base) {
          const query = (request.originalUrl ?? "").split("?").slice(1)
          response.writeHead(302, { location: [`${encodeURI(base)}/`, ...query].join("?") }).end()

          return
        }

        if (base && !url.startsWith(`${base}/`)) return next()

        if (known !== site) {
          known = site
          files = filesOf(site)
        }

        const at = url.slice(base.length)
        const target = site.redirects[at.replace(/(.)\/$/, "$1")]

        if (target) {
          response.writeHead(302, { location: target.startsWith("/") ? base + target : target }).end()

          return
        }

        const file = isReplaced(root, at) ? undefined : files.get(at)

        try {
          // Its name can have escapes in it that only this may read.
          const image = await sizedImage(root, (request.originalUrl ?? "").split("?")[0]!.slice(encodeURI(base).length))

          if (image) return void response.writeHead(200, { "content-type": "image/webp" }).end(image)

          if (!file) return next()

          const body = await file()
          response.writeHead(200, { "content-type": contentType(at) }).end(body)
        } catch (error) {
          next(error)
        }
      })
    },

    hotUpdate: {
      order: "pre",
      async handler({ file, server, type }) {
        if (this.environment.name !== "rsc") return undefined

        const { site } = state
        // A page may be waiting for a preview that didn't exist yet.
        const content =
          isContent(site.config, file) ||
          (type === "create" && site.config.previews.some((folder) => isInside(folder, file)))
        const dependents = users.get(file)
        const typed =
          /\.[cm]?tsx?$/.test(file) &&
          site.config.projects.some((project) => project.api.length) &&
          site.compiler.types.isUsed(file)

        if (!content && !dependents && !typed) return undefined

        site.compiler.invalidate(file)
        await state.reload()
        refresh(server, this.environment, [file, ...(dependents ?? [])])

        // A component file still gets its own update, on top of the pages that show it.
        return content ? [] : undefined
      },
    },
  }

  function refresh(server: ViteDevServer, rsc: DevEnvironment, ids: string[]) {
    const generated = state.site.pages.filter((page) => !page.source).map((page) => `\0${moduleOf(page)}`)

    for (const id of [`\0${sitePath}`, ...ids, ...generated]) {
      const module = rsc.moduleGraph.getModuleById(id)

      if (module) rsc.moduleGraph.invalidateModule(module)
    }

    // The server has to forget its modules before the browser asks for the page again.
    if (isRunnableDevEnvironment(rsc)) rsc.runner.clearCache()

    server.environments.client.hot.send({ type: "custom", event: "rsc:update", data: { type: "docpine" } })
  }
}

/** Vite watches the project folder; content and types can live outside it. */
function watchOutside(server: ViteDevServer, { config }: Site) {
  const { root, projects, blog, changelog } = config
  const targets = [
    ...projects.flatMap((project) => [project.content, ...project.api.map((api) => path.dirname(api.entry))]),
    ...(blog ? [blog] : []),
    ...(Array.isArray(changelog) ? changelog : []),
    ...config.previews,
  ]
  server.watcher.add(targets.map((target) => path.resolve(root, target)).filter((target) => !isInside(root, target)))
}

function siteModule(site: Site, moduleOf: (page: SourcePage) => string) {
  const json = JSON.stringify
  const pages = site.pages.map((page) => {
    const data = {
      page: publicPage(page),
      ...pageContext(site, page),
      markdown: site.info.base + markdownUrl(page.url),
    }

    return `{ ...${json(data)}, load: () => import(${json(moduleOf(page))}) }`
  })

  return `export const site = ${json(site.info)}\nexport const navs = ${json(site.navs)}\nexport const redirects = ${json(site.redirects)}\nexport const pages = [\n${pages.join(",\n")}\n]`
}

function eventsModule({ config }: Site) {
  if (!config.analytics) return "export const report = undefined\nexport const listen = undefined"

  // Loaded from the browser only, since analytics code expects `window` to exist.
  return `const load = () => import(${JSON.stringify(slash(path.resolve(config.root, config.analytics)))})
export const report = (path) => {
  const page = { path, title: document.title }
  load().then(({ pageView }) => pageView?.(page))
}
export const listen = () => {
  const onEvent = ({ detail }) => load().then(({ event }) => event?.(detail.name, detail.data))
  document.addEventListener("docpine:event", onEvent)
  return () => document.removeEventListener("docpine:event", onEvent)
}`
}

/** The playground offers what the preview it starts from imports. */
async function playgroundModule(file: string) {
  const { imports } = await readPreview([path.dirname(file)], path.basename(file).replace(/\.[jt]sx$/, ""))
  const names = [...new Set(["react", "react/jsx-runtime", ...imports])]

  return `"use client"
import { createElement } from "react"
import Playground from "${componentPrefix}Playground"
const modules = {
${names.map((name) => `  ${JSON.stringify(name)}: () => import(${JSON.stringify(name.startsWith(".") ? slash(path.resolve(path.dirname(file), name)) : name)}),`).join("\n")}
}
export default function DocpinePlayground(props) {
  return createElement(Playground, { ...props, modules })
}`
}

async function stylesModule(
  context: { addWatchFile(file: string): void },
  { root, theme: themeFile, codeTheme }: Site["config"]
) {
  const theme = themeFile && path.resolve(root, themeFile)
  const styles = uiFile("@docpine/ui/styles.css")
  // Tailwind skips what .gitignore lists, but a new project may not have one yet. The
  // packages come after that, because a later source wins and they are in node_modules.
  const sources = [
    ...["node_modules", "dist"].map((name) => `@source not ${JSON.stringify(path.join(root, name))};`),
    ...[path.dirname(styles), path.join(path.dirname(here), "runtime")].map(
      (folder) => `@source ${JSON.stringify(folder)};`
    ),
  ].join("\n")
  const base = `@import ${JSON.stringify(styles)};\n`
  const colors = codeTheme
    ? `\n:root {${Object.entries(await codeColors(codeTheme))
        .map(([part, color]) => ` --code-${part}: ${color};`)
        .join("")} }\n`
    : ""
  let css = ""

  if (theme && existsSync(theme)) {
    context.addWatchFile(theme)
    css = await readFile(theme, "utf8")
  }

  const { remote, imports, rules } = splitTheme(css)

  return [...remote, base, ...imports, sources, colors, followSystem(rules)].join("\n")
}

// An address can have a semicolon in it, as those of Google Fonts do.
const header = /\/\*[\s\S]*?\*\/|@(?:import|charset|layer)\b(?:"[^"]*"|'[^']*'|url\([^"')]*\)|[^;"'{])*;/g

/**
 * CSS ignores an import below other rules. Tailwind puts the text of a file in place of its import, so one from
 * another site has to come before Docpine's own styles.
 */
function splitTheme(css: string) {
  const [top] = new RegExp(`^(?:\\s*(?:${header.source}))*`).exec(css)!
  // The file was read as UTF-8, and a charset is an error anywhere but in the first line.
  const statements = (top.match(header) ?? []).filter((text) => !text.startsWith("@charset"))
  const isRemote = (text: string) => /^@import\s+(?:url\(\s*)?["']?(?:https?:)?\/\//.test(text)

  return {
    remote: statements.filter(isRemote),
    imports: statements.filter((text) => !isRemote(text)),
    rules: css.slice(top.length),
  }
}

/**
 * Themes made for shadcn put dark tokens in `.dark`, which needs a script to set
 * the class. This applies them for a dark system too, so they work without one.
 */
export function followSystem(css: string) {
  return css.replace(
    /^(?:\.dark|:root\.dark)\s*\{([^{}]*)\}/gm,
    (block, body: string) => `${block}\n@media (prefers-color-scheme: dark) {\n:root:not(.light) {${body}}\n}`
  )
}
