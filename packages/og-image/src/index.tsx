import type { ImageResponseOptions as VercelOptions } from "@vercel/og"
import type { Page, Plugin, SiteInfo } from "@docpine/kit"
import type { ReactElement } from "react"
import type { ImageResponseOptions as TakumiOptions } from "takumi-js/response"

export type OgImageOptions = {
  /** Draws a page's image. Both renderers take inline styles, laid out with flexbox. */
  template?: (page: Page, site: SiteInfo) => ReactElement
} & (
  | {
      /** The package that draws the images, which you install: `@vercel/og` for "vercel", `takumi-js` for "takumi". */
      renderer: "vercel"
      /** The renderer's own options, such as `fonts`. Images are 1200 by 630 pixels unless these say otherwise. */
      options?: VercelOptions
    }
  | { renderer: "takumi"; options?: TakumiOptions }
)

// Both have an `ImageResponse` that takes an element and options.
const packages = { vercel: "@vercel/og", takumi: "takumi-js/response" }

/** Gives every page without an `image` of its own a link preview that shows its title and description. */
export function ogImage({ template = card, ...own }: OgImageOptions): Plugin {
  const extension = (own.renderer === "takumi" && own.options?.format) || "png"

  return {
    name: "og-image",
    setup({ site, pages }) {
      if (!Object.hasOwn(packages, own.renderer)) throw new Error('`renderer` must be "vercel" or "takumi"')

      if (!site.origin) throw new Error("set `site` in the config, because link previews only load full addresses")

      const files: Record<string, () => Promise<Uint8Array>> = {}

      for (const page of pages) {
        if (page.frontmatter.image) continue

        const url = `/og${page.url === "/" ? "/index" : page.url}.${extension}`
        page.frontmatter.image = url
        files[url] = async () => {
          // Loaded here, so commands that draw nothing don't wait for it.
          const { ImageResponse } = await import(packages[own.renderer])
          const image: Response = new ImageResponse(template(page, site), { width: 1200, height: 630, ...own.options })

          return new Uint8Array(await image.arrayBuffer())
        }
      }

      return { files }
    },
  }
}

function card(page: Page, site: SiteInfo) {
  const description = page.description ?? site.description

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxSizing: "border-box",
        width: "100%",
        height: "100%",
        padding: 80,
        background: "#0a0a0a",
        color: "#fafafa",
      }}
    >
      <div style={{ display: "flex", fontSize: 32, color: "#a1a1a1" }}>
        {page.title === site.title ? "" : site.title}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "block", fontSize: 72, lineHeight: 1.1, letterSpacing: "-0.03em", lineClamp: 3 }}>
          {page.title}
        </div>
        {description && (
          <div
            style={{ display: "block", marginTop: 24, fontSize: 32, lineHeight: 1.4, color: "#a1a1a1", lineClamp: 2 }}
          >
            {description}
          </div>
        )}
      </div>
    </div>
  )
}
