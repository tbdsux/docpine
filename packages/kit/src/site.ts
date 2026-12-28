import { existsSync, statSync } from "node:fs"
import path from "node:path"

import {
  buildNav,
  checkDuplicates,
  checkLinks,
  createLinkResolver,
  createPage,
  findTrail,
  flattenNav,
  isInside,
  isListed,
  isMetaFile,
  lastUpdated,
  loadContent,
  slash,
  toSearchDocs,
  writeMarkdown,
  type Content,
  type NavItem,
  type Page,
  type Problem,
  type SearchDoc,
  type SourcePage,
} from "@docpine/core"
import { apiPages, createCompiler, DocpineError, type Compiler } from "@docpine/mdx"
import type { SiteInfo } from "@docpine/ui/site"
import GithubSlugger from "github-slugger"

import { changelogText } from "./changelog.js"
import { builtins, componentPrefix } from "./components.js"
import type { FileTools, PluginInput, ResolvedConfig } from "./config.js"
import { loadModule } from "./load-module.js"

/** Everything Docpine knows about a site, read from its files. */
export type Site = {
  config: ResolvedConfig
  info: SiteInfo
  pages: SourcePage[]
  /** The sidebar of each project. */
  navs: Record<string, NavItem[]>
  /** The pages that list blog posts, by URL. */
  lists: Map<string, PostList>
  /** The page that a link in another page leads to. */
  findPage: (from: SourcePage, href: string) => SourcePage | undefined
  redirects: Record<string, string>
  /** What plugins add next to the pages, by URL. */
  files: Map<string, () => Promise<string | Uint8Array>>
  problems: Problem[]
  compiler: Compiler
  /** The compiled module for a page. */
  compile: (page: SourcePage) => Promise<{ value: string; deps: string[] }>
}

/** One page of blog posts, all of them or those with a tag, and the pages before and after it. */
export type PostList = { page: SourcePage; posts: string[]; previous?: SourcePage; next?: SourcePage }

const cacheFolder = "node_modules/.cache/docpine"
const postsPerPage = 10

/** Drafts are there only while writing, in `docpine dev`. */
export async function loadSite(
  config: ResolvedConfig,
  previous?: Site,
  { drafts = false }: { drafts?: boolean } = {}
): Promise<Site> {
  const { root, projects } = config
  const problems: Problem[] = []
  const pages: SourcePage[] = []
  const contents = new Map<string, Content>()
  const navs: Site["navs"] = {}
  const lists: Site["lists"] = new Map()
  const files: Site["files"] = new Map()
  const navLinks: { file: string; href: string }[] = []
  let current: Site

  const components = new Map(
    [...builtins.keys(), ...Object.keys(config.components)].map((name) => [name, componentPrefix + name])
  )
  const feed = config.blog && config.origin ? "/blog/rss.xml" : undefined
  // What Docpine writes next to the pages.
  const written = ["/search.json", "/llms.txt", "/llms-full.txt", feed, config.origin && "/sitemap.xml"]
  const publicFolder = path.join(root, "public")
  const isFile = (url: string) =>
    written.includes(url) ||
    files.has(url) ||
    // A host opens a folder's index.html.
    [url, `${url}/index.html`]
      .map((name) => path.join(publicFolder, name))
      .some((file) => isInside(publicFolder, file) && existsSync(file) && statSync(file).isFile())
  // One compiler for the whole session keeps what it knows about types.
  const compiler =
    previous?.compiler ??
    createCompiler({
      root,
      previews: config.previews,
      registry: config.registry,
      showCode: config.showCode,
      components: () => components,
      linksKey: () => shared.key,
      link: (page, href) => shared.link(page, href),
      remarkPlugins: config.mdx?.remarkPlugins,
      rehypePlugins: config.mdx?.rehypePlugins,
      math: config.math,
      codeTheme: config.codeTheme,
      cache: path.join(root, cacheFolder),
    })
  const shared = previous
    ? sharedOf.get(previous.compiler)!
    : { key: "", link: (_page: SourcePage, href: string) => ({ url: href }) as { url: string; problem?: undefined } }
  sharedOf.set(compiler, shared)
  // Pages with a file, and those that Docpine writes.
  const plugins = compiler.pluginsOf({ source: "page" })
  const ownPlugins = compiler.pluginsOf({})

  await Promise.all(
    projects.map(async (project) => {
      const content = await loadContent({
        root,
        dir: project.content,
        base: project.path,
        project: project.name,
        loadMeta: loadModule,
        plugins,
        drafts,
      })
      addApi(content, project, compiler)

      for (const { order = [], file } of content.metas.values())
        for (const entry of order)
          if (typeof entry === "object" && entry.href !== undefined) navLinks.push({ file, href: entry.href })

      contents.set(project.name, content)
      pages.push(...content.pages)
      problems.push(...content.problems)
      await addDates(content.pages, root, project.content)
    })
  )
  // Promise.all finishes in any order, and the order shows in search and llms.txt.
  const order = projects.map((project) => project.name)
  pages.sort((a, b) => order.indexOf(a.project) - order.indexOf(b.project))

  if (config.blog) {
    const blog = await loadContent({
      root,
      dir: config.blog,
      base: "/blog",
      project: "blog",
      kind: "blog",
      loadMeta: loadModule,
      plugins,
      drafts,
    })
    // In dev, a post can be without its date for a while.
    blog.pages.sort((a, b) => String(b.frontmatter.date ?? "").localeCompare(String(a.frontmatter.date ?? "")))
    await addDates(blog.pages, root, config.blog)

    for (const list of listPosts(blog.pages)) {
      pages.push(list.page)
      lists.set(list.page.url, list)
    }

    pages.push(...blog.pages)
    problems.push(...blog.problems)
  }

  if (config.changelog) {
    const { page, problems: found } = createPage({
      path: "changelog",
      text: await changelogText(config.changelog, root),
      format: "mdx",
      file: "changelog",
      project: "changelog",
      kind: "changelog",
      plugins: ownPlugins,
    })
    pages.push(page)
    problems.push(...found)
  }

  const info: SiteInfo = {
    title: config.title,
    description: config.description,
    origin: config.origin,
    base: config.base,
    icon: ["icon.svg", "favicon.svg", "favicon.png", "favicon.ico"].find((name) =>
      existsSync(path.join(root, "public", name))
    ),
    image: config.image,
    banner: config.banner,
    links: config.links,
    repo: config.repo,
    projects: projects.map(({ name, title, path }) => ({ name, title, url: path || "/" })),
    ...(config.blog && { blog: "/blog" }),
    feed,
    ...(config.changelog && { changelog: "/changelog" }),
    feedback: config.feedback?.endpoint,
    ask: config.ask?.endpoint,
  }

  const own = new Set([...written, ...pages.map((page) => markdownUrl(page.url))])
  // Files are made once the site is ready, and so is their text.
  const tools: FileTools = { markdown: (page) => pageMarkdown(current, page as SourcePage) }
  problems.push(...(await runPlugins(config.plugins, { site: info, pages, root }, files, own, tools)))

  // A plugin can change what the sidebar shows, such as a title.
  for (const [name, content] of contents) {
    const { nav, problems: found } = buildNav(content)
    navs[name] = nav
    problems.push(...found)
  }

  const redirects = { ...config.redirects }
  const urls = new Set(pages.map((page) => page.url))
  const first = (name: string) => flattenNav(navs[name] ?? [])[0]?.url

  for (const project of projects) {
    // A site or project without an index page opens on its first one.
    const home = project.path || "/"
    const target = first(project.name)

    if (!urls.has(home) && !redirects[home] && target) redirects[home] = target
  }

  if (!urls.has("/") && !redirects["/"] && projects[0]) {
    const { name, content } = projects[0]
    const target = first(name)

    if (target) redirects["/"] = target
    // A folder that isn't there is reported already.
    else if (existsSync(path.resolve(root, content)))
      problems.push({ file: content, message: "there is no page for the site to open on. Add index.md or index.mdx" })
  }

  for (const [from, to] of Object.entries(redirects)) {
    const target = to.split(/[?#]/)[0]!

    if (urls.has(from))
      problems.push({ file: "docpine.config.ts", message: `the redirect from "${from}" hides the page at that URL` })

    if (target.startsWith("/") && !urls.has(target) && !isFile(target))
      problems.push({
        file: "docpine.config.ts",
        message: `the redirect from "${from}" goes to "${to}", which doesn't exist`,
      })
  }

  const targets = {
    pages,
    redirects,
    isFile: (url: string) => isFile(url) || (url.endsWith(".md") && urls.has(url.slice(0, -3))),
  }
  problems.push(...checkDuplicates(pages), ...checkLinks(targets))
  const resolve = createLinkResolver(targets)

  for (const { href } of config.links) {
    const { problem } = resolve(undefined, href)

    if (problem) problems.push({ file: "docpine.config.ts", message: `broken header link "${href}": ${problem}` })
  }

  for (const { file, href } of navLinks) {
    const { problem } = resolve(undefined, href)

    if (problem) problems.push({ file, message: `broken link "${href}": ${problem}` })
  }

  if (config.banner?.href) {
    const { href } = config.banner
    const { problem } = resolve(undefined, href)

    if (problem) problems.push({ file: "docpine.config.ts", message: `broken banner link "${href}": ${problem}` })
  }

  const byUrl = new Map(pages.map((page) => [page.url, page]))

  shared.key = JSON.stringify([config.base, pages.map((page) => [page.project, page.path, page.url]), redirects])
  shared.link = (page, href) => {
    const { url } = resolve(page, href)

    return { url: url.startsWith("/") && !url.startsWith("//") ? config.base + url : url }
  }

  // Asking for a page twice, as the build does, compiles it once.
  const compiled = new Map<SourcePage, ReturnType<Site["compile"]>>()
  current = {
    config,
    pages,
    navs,
    lists,
    findPage: (from, href) => byUrl.get(resolve(from, href).url.split(/[?#]/)[0]!),
    redirects,
    problems,
    compiler,
    info,
    files,
    compile(page) {
      let result = compiled.get(page)

      if (!result) {
        result = compiler.compile(page)
        compiled.set(page, result)
        // A failed page is compiled again once its file is fixed.
        result.catch(() => compiled.delete(page))
      }

      return result
    },
  }

  return current
}

/** The pages of the blog's index and of each tag. Fills in the tags of the posts on the way. */
function listPosts(all: SourcePage[]): PostList[] {
  const posts = all.filter(isListed)
  const tags = new Map<string, { name: string; url: string; posts: SourcePage[] }>()
  const tagsOf = (page: SourcePage) =>
    ((page.frontmatter.tags as string[] | undefined) ?? []).map((name) => ({
      name,
      slug: new GithubSlugger().slug(name),
    }))

  for (const post of posts)
    for (const { name, slug } of tagsOf(post)) {
      // `Release` and `release` are one tag.
      if (!tags.has(slug)) tags.set(slug, { name, url: `/blog/tags/${slug}`, posts: [] })

      const tag = tags.get(slug)!

      if (tag.posts.at(-1) !== post) tag.posts.push(post)
    }

  for (const page of all) {
    const own = new Set(tagsOf(page).map(({ slug }) => tags.get(slug)))
    page.tags = [...own].flatMap((tag) => (tag ? [{ name: tag.name, url: tag.url }] : []))
  }

  return [
    ...paginate("Blog", "", posts),
    ...[...tags].flatMap(([slug, tag]) => paginate(`Posts about ${tag.name}`, `tags/${slug}`, tag.posts)),
  ]
}

function paginate(title: string, at: string, posts: SourcePage[]): PostList[] {
  const lists = Array.from({ length: Math.ceil(posts.length / postsPerPage) || 1 }, (_, index): PostList => {
    const isIndex = !at && !index
    const { page } = createPage({
      path: isIndex ? "index" : [at, index && `page/${index + 1}`].filter(Boolean).join("/"),
      // Search and the sitemap have the posts themselves, so one list is enough there.
      text: `---\ntitle: ${JSON.stringify(index ? `${title}, page ${index + 1}` : title)}\nunlisted: ${!isIndex}\n---\n`,
      format: "mdx",
      file: "blog",
      base: "/blog",
      project: "blog",
    })
    const own = posts.slice(index * postsPerPage, (index + 1) * postsPerPage)

    return { page: { ...page, kind: "blog" }, posts: own.map((post) => post.url) }
  })

  return lists.map((list, index) => ({ ...list, previous: lists[index - 1]?.page, next: lists[index + 1]?.page }))
}

type Shared = { key: string; link: (page: SourcePage, href: string) => { url: string; problem?: undefined } }
const sharedOf = new WeakMap<Compiler, Shared>()

function addApi(content: Content, project: ResolvedConfig["projects"][number], compiler: Compiler) {
  for (const { entry, path: at, title } of project.api) {
    try {
      const { value } = compiler.types.api(entry)
      const folder = at && `${at}/`
      const generated = apiPages(value, { base: `${project.path}/${folder}`.slice(0, -1), title })

      for (const { path: name, text } of generated) {
        const { page, problems } = createPage({
          path: folder + name,
          text,
          format: "mdx",
          file: `${entry} (${name})`,
          base: project.path,
          project: project.name,
          kind: "api",
          plugins: compiler.pluginsOf({}),
        })
        content.pages.push(page)
        content.problems.push(...problems)
      }

      if (!content.metas.has(at)) content.metas.set(at, { title, file: entry })
    } catch (error) {
      content.problems.push({ file: entry, message: (error as Error).message })
    }
  }
}

async function addDates(pages: SourcePage[], root: string, dir: string) {
  const folder = path.resolve(root, dir)

  if (!existsSync(folder)) return

  const dates = await lastUpdated(folder)

  for (const page of pages) {
    if (!page.source) continue

    const date = dates.get(slash(path.relative(folder, path.resolve(root, page.source))))

    if (date) page.updatedAt = date
  }
}

/** Lets each plugin change the pages, and collects the files they add. Returns what went wrong. */
async function runPlugins(
  plugins: ResolvedConfig["plugins"],
  input: PluginInput,
  files: Site["files"],
  written: Set<unknown>,
  tools: FileTools
) {
  const problems: Problem[] = []

  for (const plugin of plugins) {
    const fail = (message: string) =>
      problems.push({ file: "docpine.config.ts", message: `the plugin "${plugin.name}" ${message}` })
    const result = await Promise.resolve()
      .then(() => plugin.setup(input))
      .catch((error: Error) => void fail(`failed: ${error.message}`))

    for (const [url, make] of Object.entries((result || {}).files ?? {})) {
      if (!url.startsWith("/")) fail(`adds the file "${url}", which must start with "/"`)
      else if (written.has(url) || files.has(url)) fail(`adds the file "${url}", which is there already`)
      else
        files.set(url, async () => {
          try {
            return await make(tools)
          } catch (error) {
            const { message } = error as Error

            throw new Error(`the plugin "${plugin.name}" couldn't make ${url}: ${message}`, { cause: error })
          }
        })
    }
  }

  return problems
}

/** `/guides/install` has its copy at `/guides/install.md`. */
export const markdownUrl = (url: string) => (url === "/" ? "/index.md" : `${url}.md`)

/** The page record without the text it was made from. */
export function publicPage(page: SourcePage): Page {
  const { path: _p, body: _b, format: _f, ids: _i, links: _l, ...rest } = page

  return rest
}

/** What a page's layout shows around its text. */
export function pageContext(site: Site, page: SourcePage) {
  const nav = site.navs[page.project] ?? []
  const posts = site.lists.get(page.url)
  const list =
    page.kind === "blog"
      ? site.pages.filter((item) => item.kind === "blog" && item.source && isListed(item))
      : flattenNav(nav)
  const index = list.findIndex((item) => item.url === page.url)
  // The sidebar's label can be short because its folder is right above it. Here it stands alone.
  const pick = (item: { url: string } | undefined) =>
    item && { title: site.pages.find((other) => other.url === item.url)!.title, url: item.url }
  // A page can name another page to go on to, or none.
  const neighbor = (key: "previous" | "next", fallback: { url: string } | undefined) => {
    const own = page.frontmatter[key]

    return pick(own === false ? undefined : typeof own === "string" ? site.findPage(page, own) : fallback)
  }

  const { repo, editUrl = repo && `${repo.replace(/\/$/, "")}/edit/main/{path}` } = site.config

  return {
    trail: (findTrail(nav, page.url) ?? []).map(({ title }) => ({ title, collapsed: false, items: [] })),
    previous: posts ? pick(posts.previous) : neighbor("previous", index > 0 ? list[index - 1] : undefined),
    next: posts ? pick(posts.next) : neighbor("next", index >= 0 ? list[index + 1] : undefined),
    posts: posts?.posts,
    editUrl: page.source && editUrl?.replace("{path}", page.source),
  }
}

/** Compiles every page and returns every problem in the site. */
export async function checkSite(site: Site): Promise<Problem[]> {
  const results = await Promise.all(
    site.pages.map((page) =>
      site.compile(page).then(
        () => [],
        (error: unknown) => {
          if (error instanceof DocpineError) return error.problems

          throw error
        }
      )
    )
  )
  const seen = new Set<string>()

  return [...site.problems, ...results.flat()].filter((problem) => {
    const key = JSON.stringify([problem.file, problem.line, problem.message])

    return !seen.has(key) && seen.add(key)
  })
}

/** A page's Markdown copy, with its title and description on top. */
export async function pageMarkdown(site: Site, page: SourcePage) {
  const { value } = await site.compiler.markdown(page)
  const text = writeMarkdown(value, site.compiler.pluginsOf(page)).trim()
  const list = site.lists.get(page.url)
  // An agent can't go through pages, so the blog's own copy has every post.
  const posts = site.pages.filter(
    (item) =>
      list &&
      item.kind === "blog" &&
      item.source &&
      isListed(item) &&
      (page.url === "/blog" || list.posts.includes(item.url))
  )

  return [
    `# ${page.title}`,
    page.description,
    text,
    posts.map((post) => `- [${post.title}](${site.info.origin + site.info.base + post.url})`).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n")
}

export async function searchDocs(site: Site): Promise<SearchDoc[]> {
  const docs = await Promise.all(
    site.pages.filter(isListed).map(async (page) => {
      const { value } = await site.compiler.markdown(page)

      return toSearchDocs(page, structuredClone(value))
    })
  )

  return docs.flat()
}

/** Whether a change to this file can change the site's pages. */
export function isContent(config: ResolvedConfig, file: string) {
  const folders = [...config.projects.map((project) => project.content), ...(config.blog ? [config.blog] : [])]
  const inside = folders.some((folder) => isInside(path.resolve(config.root, folder), file))

  if (inside && (/\.mdx?$/.test(file) || isMetaFile(file))) return true

  // Vite names changed files with forward slashes on every system.
  return (
    Array.isArray(config.changelog) && config.changelog.some((item) => slash(path.resolve(config.root, item)) === file)
  )
}
