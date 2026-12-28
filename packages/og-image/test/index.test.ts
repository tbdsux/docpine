import type { Page, SiteInfo } from "@docpine/kit"
import { createElement } from "react"
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { ogImage, type OgImageOptions } from "../dist/index.js"

const site = { title: "Acme", origin: "https://a.dev", base: "" } as SiteInfo
const page = (url: string, frontmatter = {}) => ({ url, title: `Page ${url}`, frontmatter }) as Page
const tools = { markdown: () => Promise.resolve("") }
const run = async (options: OgImageOptions, pages: Page[], info = site) =>
  ((await ogImage(options).setup({ site: info, pages, root: "" })) || {}).files ?? {}

describe("the og-image plugin", () => {
  it("gives each page an image, except those with their own", async () => {
    const pages = [page("/"), page("/guides/install"), page("/own", { image: "/own.png" })]
    const files = await run({ renderer: "takumi" }, pages)
    expect(Object.keys(files)).toEqual(["/og/index.png", "/og/guides/install.png"])
    expect(pages.map((item) => item.frontmatter.image)).toEqual(["/og/index.png", "/og/guides/install.png", "/own.png"])
  })

  it.each(["vercel", "takumi"] as const)("draws the page's title inside the image with %s", async (renderer) => {
    const draw = async (title: string) => {
      const files = await run({ renderer }, [{ ...page("/"), title }])

      return sharp(await files["/og/index.png"]!(tools))
    }

    const image = await draw("A long title ".repeat(20))
    expect(await image.metadata()).toMatchObject({ format: "png", width: 1200, height: 630 })
    // The padding is empty on every side, so nothing was cut off.
    const { info } = await image.trim().toBuffer({ resolveWithObject: true })
    expect(info.width).toBeLessThanOrEqual(1040)
    expect(info.height).toBeLessThanOrEqual(470)
    expect(await (await draw("One")).toBuffer()).not.toEqual(await (await draw("Two")).toBuffer())
  })

  it("takes a template and the renderer's own options", async () => {
    const template = ({ title }: Page, { title: name }: SiteInfo) =>
      createElement("div", { style: { width: "100%", height: "100%", background: "#ff0000" } }, name && title && "")
    const options = { format: "webp", width: 600, height: 315 } as const
    const files = await run({ renderer: "takumi", template, options }, [page("/a")])
    const image = sharp(await files["/og/a.webp"]!(tools))
    expect(await image.metadata()).toMatchObject({ format: "webp", width: 600, height: 315 })
    expect((await image.stats()).dominant).toMatchObject({ r: 248, g: 8, b: 8 })
  })

  it("says what's missing", async () => {
    await expect(run({ renderer: "gone" as "vercel" }, [])).rejects.toThrow('must be "vercel" or "takumi"')
    await expect(run({ renderer: "vercel" }, [], { ...site, origin: "" })).rejects.toThrow("set `site`")
  })
})
