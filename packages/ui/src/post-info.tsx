import type { Page } from "@docpine/core"

/** The same text on every machine that builds the site. */
export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  })

/** A blog post's date, authors, reading time and tags. */
export function PostInfo({ page, base }: { page: Page; base: string }) {
  const { author, date } = page.frontmatter as { author?: string | string[]; date?: string }
  const authors = [author ?? []].flat().join(", ")

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <p>
        {date && <time dateTime={date}>{formatDate(date)}</time>}
        {authors && ` · ${authors}`}
        {page.readingTime && ` · ${page.readingTime} min read`}
      </p>
      {!!page.tags?.length && (
        <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
          {page.tags.map(({ name, url }) => (
            <li key={url}>
              <a
                href={base + url}
                className="rounded-full border px-2 py-0.5 text-xs hover:bg-muted hover:text-foreground"
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
