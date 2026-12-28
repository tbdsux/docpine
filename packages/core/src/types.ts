export type Heading = { id: string; text: string; level: number }

export type PageKind = "doc" | "api" | "blog" | "changelog"

export type Page = {
  /** Stable, based on the file path. */
  id: string
  /** Without the base path, such as "/guides/install". */
  url: string
  /** "default" when the site has one project. */
  project: string
  /** "doc", "api", "blog" or "changelog". */
  kind: PageKind
  /** Always "en" in v0.1. */
  locale: string
  /** Always "latest" in v0.1. */
  version: string
  title: string
  description?: string
  /** What the page's outline lists. */
  headings: Heading[]
  /** Minutes, for a blog post. */
  readingTime?: number
  /** A blog post's tags, with the page that lists the posts of each. */
  tags?: { name: string; url: string }[]
  /** File path relative to the project root; empty for generated pages. */
  source?: string
  /** ISO date of the last commit that touched the file. */
  updatedAt?: string
  /** What the top of the page's file sets, with any fields of the author's own. */
  frontmatter: Record<string, unknown>
}

/** A page with the text it was read from. */
export type SourcePage = Page & {
  /** Path inside the content folder, without its extension. Navigation follows it. */
  path: string
  /** The file's text with the frontmatter blanked out, so line numbers match the file. */
  body: string
  format: "md" | "mdx"
  /** Every id a link can point at, of any heading level. */
  ids: string[]
  links: Link[]
}

export type Link = { href: string; line: number; column: number }

export type Problem = {
  file: string
  line?: number
  column?: number
  message: string
}

/** What a folder's `_meta.ts` can set. */
export type Meta = {
  /** The folder's label. Defaults to its name. */
  title?: string
  /** Starts closed in the sidebar. */
  collapsed?: boolean
  /**
   * File and folder names, in order. The rest follow by title. `"---"` draws a line, and an object
   * adds a link, or a heading when it has no `href`.
   */
  order?: (string | { title: string; href?: string })[]
  /** Sidebar labels, by file or folder name. */
  labels?: Record<string, string>
}

export type NavPage = { title: string; url: string; badge?: string }
export type NavFolder = { title: string; collapsed: boolean; items: NavItem[] }
/** A link from `_meta.ts`: a path on this site without the base path, or a full address. */
export type NavLink = { title: string; href: string }
/** A line in the sidebar, or a heading when it has text. */
export type NavDivider = { divider: string }
export type NavItem = NavPage | NavFolder | NavLink | NavDivider

export type SearchDoc = {
  /** The page's URL, with the heading's id for a section. */
  id: string
  project: string
  kind: PageKind
  title: string
  /** The section's heading; empty for the text above the first one. */
  heading: string
  text: string
}
