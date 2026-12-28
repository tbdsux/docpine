import type { Page, Plugin, SiteInfo } from "@docpine/kit"

/** Tells search engines what each page is, as JSON-LD. */
export function structuredData(): Plugin {
  return {
    name: "structured-data",
    setup({ site, pages }) {
      if (!site.origin) throw new Error("set `site` in the config, because search engines need full addresses")

      const byUrl = new Map(pages.map((page) => [page.url, page]))

      for (const page of pages) {
        // Search engines are told to leave these alone.
        if (page.frontmatter.unlisted === true) continue

        const graph = [describe(page, site), breadcrumbs(page, site, byUrl)].filter((item) => item !== undefined)

        if (graph.length)
          page.frontmatter.head = [
            ...((page.frontmatter.head as object[]) ?? []),
            { jsonLd: { "@context": "https://schema.org", "@graph": graph } },
          ]
      }
    },
  }
}

const address = (site: SiteInfo, path: string) => encodeURI(site.origin + site.base + path)

function describe(page: Page, site: SiteInfo) {
  const { url, title, description, kind, updatedAt, frontmatter } = page

  if (url === "/")
    return {
      "@type": "WebSite",
      name: site.title,
      url: address(site, "/"),
      description: description ?? site.description,
    }

  const isPost = kind === "blog" && !!page.source

  // The changelog and the blog's lists are neither.
  if (!isPost && kind !== "doc" && kind !== "api") return undefined

  const { image, date, author } = frontmatter

  return {
    "@type": isPost ? "BlogPosting" : "TechArticle",
    headline: title,
    description,
    url: address(site, url),
    // JSON leaves out what isn't there.
    image: typeof image === "string" ? (image.startsWith("/") ? address(site, image) : image) : undefined,
    datePublished: isPost ? date : undefined,
    dateModified: updatedAt,
    author: author ? [author].flat().map((name) => ({ "@type": "Person", name })) : undefined,
  }
}

/** The pages above this one, by address. A folder without a page of its own has none to link to. */
function breadcrumbs(page: Page, site: SiteInfo, byUrl: Map<string, Page>) {
  const parts = page.url.split("/").filter(Boolean)
  const trail = parts
    .map((_, index) => byUrl.get(`/${parts.slice(0, index).join("/")}`))
    .filter((above) => above !== undefined)

  if (!trail.length) return undefined

  return {
    "@type": "BreadcrumbList",
    itemListElement: [...trail, page].map(({ url, title }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: url === "/" ? site.title : title,
      item: address(site, url),
    })),
  }
}
