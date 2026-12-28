import { humanize, isListed, type Content } from "./content.js"
import type { NavFolder, NavItem, NavPage, Problem, SourcePage } from "./types.js"

type Folder = { pages: Map<string, SourcePage>; folders: Map<string, Folder> }

/** Builds the sidebar from the folder structure and the `_meta.ts` files. */
export function buildNav({ pages, metas, drafts = [] }: Pick<Content, "pages" | "metas" | "drafts">) {
  const problems: Problem[] = []
  const newFolder = (): Folder => ({ pages: new Map(), folders: new Map() })
  const root = newFolder()

  for (const page of pages) {
    // A page that lays itself out, such as a landing page, has no sidebar to be in.
    if (page.frontmatter.layout === "page" || page.frontmatter.sidebar === false || !isListed(page)) continue

    const parts = page.path.split("/")
    const name = parts.pop()!
    let folder = root

    for (const part of parts) {
      if (!folder.folders.has(part)) folder.folders.set(part, newFolder())

      folder = folder.folders.get(part)!
    }

    folder.pages.set(name, page)
  }

  const build = (folder: Folder, at: string): NavItem[] => {
    const meta = metas.get(at)
    const { order = [], labels = {} } = meta ?? {}
    const known = new Set(
      [...pages.map((page) => page.path), ...drafts].flatMap((path) => {
        const prefix = at ? `${at}/` : ""

        return path.startsWith(prefix) ? [path.slice(prefix.length).split("/")[0]!] : []
      })
    )
    const names = order.map((entry) => (typeof entry === "string" && entry !== "---" ? entry : undefined))

    for (const name of [...names, ...Object.keys(labels)])
      if (name !== undefined && !known.has(name))
        problems.push({
          file: meta!.file,
          message: `"${name}" isn't a page or folder in ${at || "the content folder"}`,
        })

    // An index page named like its folder would show the same word twice.
    const own = at && (meta?.title ?? humanize(at.split("/").at(-1)!))
    const items: { name: string; item: NavPage | NavFolder; generated?: boolean }[] = []

    for (const [name, page] of folder.pages)
      items.push({
        name,
        item: {
          title: labels[name] ?? (name === "index" && page.title === own ? "Overview" : page.title),
          url: page.url,
          ...(typeof page.frontmatter.badge === "string" && {
            badge: page.frontmatter.badge,
          }),
        },
      })

    for (const [name, child] of folder.folders) {
      const childPath = at ? `${at}/${name}` : name
      const childMeta = metas.get(childPath)
      const children = build(child, childPath)
      const title = labels[name] ?? childMeta?.title
      const only = children.length === 1 ? children[0]! : undefined
      const index = child.pages.get("index")
      items.push({
        name,
        generated: index?.kind === "api",
        item:
          // A folder with just an index page is that page.
          only && "url" in only && index
            ? { ...only, title: title ?? index.title }
            : {
                title: title ?? humanize(name),
                collapsed: childMeta?.collapsed ?? false,
                items: children,
              },
      })
    }

    const rank = ({ name, generated }: (typeof items)[number]) => {
      const index = names.indexOf(name)

      if (index >= 0) return index

      if (name === "index") return -1

      // The API reference comes after the guides.
      return order.length + Number(generated ?? false)
    }

    // The links, lines and headings that `order` adds between the pages.
    const extras = order.flatMap((entry, index): { rank: number; title: string; item: NavItem }[] => {
      if (entry === "---") return [{ rank: index, title: "", item: { divider: "" } }]

      if (typeof entry === "string") return []

      const { title, href } = entry

      return [{ rank: index, title, item: href === undefined ? { divider: title } : { title, href } }]
    })

    return [...items.map((entry) => ({ rank: rank(entry), title: entry.item.title, item: entry.item })), ...extras]
      .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, "en"))
      .map(({ item }) => item)
  }

  const nav = build(root, "")
  // When everything is in one folder, such as `docs` next to a landing page, start inside it.
  const [only] = nav

  return { nav: nav.length === 1 && only && "items" in only ? only.items : nav, problems }
}

/** Every page in sidebar order, for the previous and next links. */
export function flattenNav(items: NavItem[]): NavPage[] {
  return items.flatMap((item) => ("items" in item ? flattenNav(item.items) : "url" in item ? [item] : []))
}

/** The folders that hold a page, outermost first. */
export function findTrail(items: NavItem[], url: string): NavFolder[] | null {
  for (const item of items) {
    if (!("items" in item)) {
      if ("url" in item && item.url === url) return []

      continue
    }

    const trail = findTrail(item.items, url)

    if (trail) return [item, ...trail]
  }

  return null
}
