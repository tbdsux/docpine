import { existsSync } from "node:fs"
import path from "node:path"

import type { Page } from "@docpine/core"
import { codeThemes, DocpineError, type CodeTheme, type CompilerOptions, type ShowCode } from "@docpine/mdx"
import type { SiteInfo } from "@docpine/ui/site"

import { loadModule } from "./load-module.js"

export type ApiConfig = {
  /** The file whose exports to document, such as "./src/index.ts". */
  entry: string
  /** Where the pages go, under the project. Defaults to "api". */
  path?: string
  /** The sidebar label. Defaults to "API reference". */
  title?: string
}

export type ProjectConfig = {
  /** Used in URLs and search. */
  name: string
  /** Defaults to the name. */
  title?: string
  /** The project's content folder. */
  content: string
  /** Where its pages go. Defaults to `/<name>`. */
  path?: string
  /** Generates a page for each export of a TypeScript file. */
  api?: string | ApiConfig | ApiConfig[]
}

/** Adds to a site. A package usually exports a function that takes options and returns one. */
export type Plugin = {
  /** Names the plugin in the problems it causes. */
  name: string
  /** Changes the pages and returns what to add. Runs each time the site is read, which in dev is after every change. */
  setup: (input: PluginInput) => PluginResult | void | Promise<PluginResult | void>
}

/** What a plugin gets. */
export type PluginInput = {
  /** What the config says about the site. */
  site: SiteInfo
  /** Every page, to change in place. */
  pages: readonly Page[]
  /** The folder of the config file. */
  root: string
}

/** What a plugin adds to a site. */
export type PluginResult = {
  /** Files to go next to the pages, by URL, such as "/humans.txt". Each is made only when it's needed. */
  files?: Record<string, (tools: FileTools) => string | Uint8Array | Promise<string | Uint8Array>>
}

/** What the function of a file gets. */
export type FileTools = {
  /** A page's text as Markdown, the same as its copy at `<page>.md`. */
  markdown: (page: Page) => Promise<string>
}

export type HeaderLink = { title: string; href: string; section?: string }

export type Config = {
  /** The site's name. */
  title: string
  /** What the site is about, for `llms.txt` and pages without a description of their own. */
  description?: string
  /** The content folder. Defaults to "./docs". */
  content?: string
  /** The site's full address. A path in it, such as `/docs`, becomes the base path. */
  site?: string
  /**
   * The picture link previews show, for pages without an `image` of their own: a file
   * in `public/`, such as "/share.png", or a full address.
   */
  image?: string
  /** A CSS file that changes design tokens. */
  theme?: string
  /** Components to add or replace, by name. */
  components?: Record<string, string>
  /**
   * Files to use in place of a module, by its name. A preview of a component made
   * for Next.js can get a plain `<img>` for "next/image", for example.
   */
  alias?: Record<string, string>
  /** The previews folder, or several. Defaults to "./previews". */
  previews?: string | string[]
  /**
   * Changes the code of previews and registry items before it's shown, such as to what
   * `shadcn add` writes. Return `{ versions }` to show several versions as tabs.
   */
  showCode?: ShowCode
  /** News above the header of every page, with an address to link it to. Readers can close it. */
  banner?: string | { text: string; href?: string }
  /** Links in the header. `section` marks a link as current anywhere below a path, such as "/docs". */
  links?: HeaderLink[]
  /** The GitHub repository, such as "https://github.com/acme/sdk". */
  repo?: string
  /** Where "Edit this page" goes, with `{path}` for the file. Defaults to the main branch of `repo`. */
  editUrl?: string
  /** Old paths and where they moved to. */
  redirects?: Record<string, string>
  /** Generates a page for each export of a TypeScript file. */
  api?: string | ApiConfig | ApiConfig[]
  /** Several projects in one site. Replaces `content` and `api`. */
  projects?: ProjectConfig[]
  /** The blog folder. */
  blog?: string
  /** Changelog files that Changesets writes, or a GitHub repository to read releases from. */
  changelog?: string | string[] | { github: string }
  /** A shadcn registry, for `<RegistryInstall>`. */
  registry?: string | { files: string[]; install?: string }
  /** Where "Was this page helpful?" posts its answers. */
  feedback?: { endpoint: string }
  /** A client file that receives page views and events. */
  analytics?: string
  /** Where Ask AI sends questions. Off when it's missing. */
  ask?: { endpoint: string }
  /** Shows `$x$` and `$$` blocks in pages as math. */
  math?: boolean
  /** The Shiki themes for code, by name, such as `{ light: "light-plus", dark: "dark-plus" }`. */
  codeTheme?: CodeTheme
  /** Remark and rehype plugins for every page. */
  mdx?: Pick<CompilerOptions, "remarkPlugins" | "rehypePlugins">
  /** Plugins for the site, which run in this order. */
  plugins?: Plugin[]
}

export type Project = {
  name: string
  title: string
  content: string
  /** Without a trailing slash; empty for the root. */
  path: string
  api: Required<ApiConfig>[]
}

export type ResolvedConfig = Omit<
  Config,
  "content" | "api" | "projects" | "changelog" | "registry" | "site" | "banner"
> & {
  root: string
  file: string
  /** The site's address without its path; empty when `site` isn't set. */
  origin: string
  /** The path the site is served under, without a trailing slash. */
  base: string
  previews: string[]
  banner?: { text: string; href?: string }
  links: HeaderLink[]
  components: Record<string, string>
  alias: Record<string, string>
  redirects: Record<string, string>
  projects: Project[]
  changelog?: string[] | { github: string }
  registry?: { files: string[]; install?: string }
  plugins: Plugin[]
}

const names = ["ts", "mts", "js", "mjs"].map((ext) => `docpine.config.${ext}`)

export async function loadConfig(root: string): Promise<ResolvedConfig> {
  const name = names.find((item) => existsSync(path.join(root, item)))

  if (!name)
    throw new DocpineError([{ file: names[0]!, message: "not found. Create it in the folder you run docpine from" }])

  const file = path.join(root, name)

  return resolveConfig(await loadModule(file), root, file)
}

/** Checks the config and fills in the defaults. */
export function resolveConfig(value: unknown, root: string, file: string): ResolvedConfig {
  const problems: string[] = []
  const fail = (message: string) => void problems.push(message)
  const config = (value && typeof value === "object" ? value : {}) as Config

  if (typeof config.title !== "string" || !config.title.trim()) fail("`title` is required")

  const known: Record<keyof Config, true> = {
    title: true,
    description: true,
    content: true,
    site: true,
    image: true,
    theme: true,
    components: true,
    alias: true,
    previews: true,
    showCode: true,
    banner: true,
    links: true,
    repo: true,
    editUrl: true,
    redirects: true,
    api: true,
    projects: true,
    blog: true,
    changelog: true,
    registry: true,
    feedback: true,
    analytics: true,
    ask: true,
    math: true,
    codeTheme: true,
    mdx: true,
    plugins: true,
  }

  for (const key of Object.keys(config)) if (!Object.hasOwn(known, key)) fail(`\`${key}\` isn't an option`)

  let origin = ""
  let base = ""

  if (config.site !== undefined) {
    const url = URL.parse(config.site)

    if (!url || !/^https?:$/.test(url.protocol))
      fail('`site` must be a full address, such as "https://docs.example.com"')
    else {
      origin = url.origin
      base = url.pathname.replace(/\/+$/, "")
    }
  }

  const exists = (option: string, target: string | undefined) => {
    if (target !== undefined && !existsSync(path.resolve(root, target)))
      fail(`\`${option}\` points at "${target}", which doesn't exist`)
  }

  if (config.image !== undefined) {
    if (/^\/(?!\/)/.test(config.image)) exists("image", `./public${config.image}`)
    else if (!/^https?:\/\//.test(config.image))
      fail('`image` must be a file in public/, such as "/share.png", or a full address')
  }

  exists("theme", config.theme)
  exists("analytics", config.analytics)
  exists("blog", config.blog)

  for (const [name, target] of Object.entries(config.components ?? {})) {
    exists(`components.${name}`, target)

    if (!/^[A-Z]/.test(name)) fail(`\`components.${name}\` must start with a capital letter`)
  }

  for (const [name, target] of Object.entries(config.alias ?? {})) exists(`alias.${name}`, target)

  const banner = typeof config.banner === "string" ? { text: config.banner } : config.banner

  if (banner && (typeof banner.text !== "string" || !banner.text.trim())) fail("`banner` needs a text")

  for (const [mode, name] of Object.entries(config.codeTheme ?? {})) {
    if (mode !== "light" && mode !== "dark") fail(`\`codeTheme.${mode}\` isn't an option. Use light and dark`)
    else if (name !== undefined && !codeThemes.includes(name))
      fail(`\`codeTheme.${mode}\` is "${name}", which isn't a Shiki theme. See https://shiki.style/themes`)
  }

  const { changelog } = config
  const changelogs = typeof changelog === "string" ? [changelog] : changelog

  if (Array.isArray(changelogs)) changelogs.forEach((target) => exists("changelog", target))
  else if (changelogs && !/^[\w.-]+\/[\w.-]+$/.test(changelogs.github))
    fail('`changelog.github` must be "owner/repository"')

  const { registry } = config
  const registries = typeof registry === "string" ? { files: [registry] } : registry
  registries?.files.forEach((target) => exists("registry", target))

  for (const [from, to] of Object.entries(config.redirects ?? {}))
    // The build writes a file at `from`, so it can't lead out of the site's folder.
    if (!from.startsWith("/") || /\/\.{1,2}(\/|$)/.test(from) || !/^(\/(?!\/)|https?:\/\/)/.test(to))
      fail(`the redirect "${from}" must go from a path that starts with "/" to a path or a full address`)

  for (const [option, target] of [
    ["feedback", config.feedback],
    ["ask", config.ask],
  ] as const)
    if (target && typeof target.endpoint !== "string") fail(`\`${option}.endpoint\` is required`)

  const { plugins = [] } = config

  if (
    !Array.isArray(plugins) ||
    !plugins.every((plugin) => typeof plugin?.name === "string" && typeof plugin.setup === "function")
  )
    fail("`plugins` must be a list of objects with a `name` and a `setup` function. Call a plugin that takes options")

  if (config.projects && (config.content || config.api))
    fail("use `content` and `api` inside each of `projects`, not next to it")

  const projects = (
    config.projects ?? [
      { name: "default", title: config.title, content: config.content ?? "./docs", path: "/", api: config.api },
    ]
  ).map((project): Project => {
    const { name, title = name, content, path: at = `/${name}`, api } = project

    if (!/^[\w-]+$/.test(name ?? "")) fail("each project needs a `name` of letters, numbers and dashes")

    if (!content) fail(`the project "${name}" needs a \`content\` folder`)

    const list = api === undefined ? [] : Array.isArray(api) ? api : [api]

    return {
      name,
      title,
      content,
      path: `/${at}`.replace(/\/+/g, "/").replace(/\/$/, ""),
      api: list.map((item) => {
        const entry = typeof item === "string" ? { entry: item } : item
        exists("api", entry.entry)
        const { path = "api", title = "API reference" } = entry

        return { entry: entry.entry, path: path.replace(/^\/+|\/+$/g, ""), title }
      }),
    }
  })

  if (new Set(projects.map((project) => project.name)).size !== projects.length)
    fail("two projects have the same `name`")

  if (problems.length) throw new DocpineError(problems.map((message) => ({ file: path.basename(file), message })))

  const absolute = (files: Record<string, string> = {}) =>
    Object.fromEntries(Object.entries(files).map(([name, target]) => [name, path.resolve(root, target)]))
  // Links and requests are looked up without the slash at the end.
  const bare = (url: string) => url.replace(/^(\/[^?#]*?)\/+(?=[?#]|$)/, "$1")
  const { content: _c, api: _a, site: _s, ...rest } = config

  return {
    ...rest,
    root,
    file,
    origin,
    base,
    projects,
    previews: [config.previews ?? "./previews"].flat().map((folder) => path.resolve(root, folder)),
    banner,
    links: config.links ?? [],
    components: absolute(config.components),
    alias: absolute(config.alias),
    redirects: Object.fromEntries(Object.entries(config.redirects ?? {}).map((entry) => entry.map(bare))),
    changelog: changelogs,
    registry: registries,
    plugins,
  }
}
