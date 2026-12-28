import type { Page } from "@docpine/core"
import type { SiteInfo } from "@docpine/ui/site"

/** React moves these into <head>. */
export function Metadata({ site, page, markdown }: { site: SiteInfo; page: Page; markdown: string }) {
  const title = page.title === site.title ? site.title : `${page.title} – ${site.title}`
  const description = page.description ?? site.description
  const url = site.origin && encodeURI(site.origin + site.base + page.url)
  const picked = typeof page.frontmatter.image === "string" ? page.frontmatter.image : site.image
  // The apps that show link previews need the full address.
  const image = picked?.startsWith("/") ? site.origin && encodeURI(site.origin + site.base + picked) : picked

  const own = (page.frontmatter.head ?? []) as {
    meta?: Record<string, string>
    link?: Record<string, string>
    jsonLd?: object
  }[]

  return (
    <>
      <title>{title}</title>
      <meta property="og:title" content={page.title} />
      <meta property="og:type" content={page.kind === "blog" && page.source ? "article" : "website"} />
      {description && <meta name="description" content={description} />}
      {description && <meta property="og:description" content={description} />}
      {image && <meta property="og:image" content={image} />}
      {image && <meta name="twitter:card" content="summary_large_image" />}
      {url && <link rel="canonical" href={url} />}
      {url && <meta property="og:url" content={url} />}
      <link rel="alternate" type="text/markdown" href={markdown} />
      {page.frontmatter.unlisted === true && <meta name="robots" content="noindex" />}
      {own.map(({ meta, link, jsonLd }, index) =>
        jsonLd ? (
          <script
            key={index}
            type="application/ld+json"
            // Without the escape, text with `</script>` in it would end the element.
            dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replaceAll("<", "\\u003c") }}
          />
        ) : meta ? (
          <meta key={index} {...meta} />
        ) : (
          <link key={index} {...link} />
        )
      )}
    </>
  )
}
