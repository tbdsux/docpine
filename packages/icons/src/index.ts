import path from "node:path"

import type { Plugin } from "@docpine/kit"
import sharp from "sharp"

export type IconsOptions = {
  /** The color behind the icon on a phone's home screen, where it can't be see-through. Defaults to white. */
  background?: string
}

/** Makes the icons for phones, older browsers and installed sites from the one in `public/`. */
export function icons({ background = "#ffffff" }: IconsOptions = {}): Plugin {
  return {
    name: "icons",
    setup({ site, pages, root }) {
      if (!site.icon || site.icon.endsWith(".ico"))
        throw new Error("add favicon.svg, icon.svg or favicon.png to public/, to make the other icons from")

      const source = path.join(root, "public", site.icon)
      const clear = { r: 0, g: 0, b: 0, alpha: 0 }

      /** The picture in the middle of a square, over `share` of its width. */
      const draw = async (size: number, share = 1, color: string | typeof clear = clear) => {
        const inner = Math.round(size * share)
        const picture = await sharp(source).resize(inner, inner, { fit: "contain", background: clear }).png().toBuffer()

        return sharp({ create: { width: size, height: size, channels: 4, background: color } })
          .composite([{ input: picture }])
          .png()
          .toBuffer()
      }

      const manifest = {
        name: site.title,
        start_url: `${site.base}/`,
        background_color: background,
        icons: [
          { src: `${site.base}/icon-192.png`, sizes: "192x192", type: "image/png" },
          { src: `${site.base}/icon-512.png`, sizes: "512x512", type: "image/png" },
          { src: `${site.base}/icon-maskable.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      }
      const links = [
        // The size keeps browsers that can show the SVG from picking this one.
        { rel: "icon", href: `${site.base}/favicon.ico`, sizes: "32x32" },
        { rel: "apple-touch-icon", href: `${site.base}/apple-touch-icon.png` },
        { rel: "manifest", href: `${site.base}/manifest.json` },
      ].map((link) => ({ link }))

      for (const page of pages) page.frontmatter.head = [...((page.frontmatter.head as object[]) ?? []), ...links]

      return {
        files: {
          "/favicon.ico": async () => ico(await draw(32), 32),
          "/apple-touch-icon.png": () => draw(180, 0.78, background),
          "/icon-192.png": () => draw(192),
          "/icon-512.png": () => draw(512),
          // Android cuts it to a circle or another shape, and promises to keep only the middle.
          "/icon-maskable.png": () => draw(512, 0.56, background),
          "/manifest.json": () => JSON.stringify(manifest),
        },
      }
    },
  }
}

/** An ICO file is a short header in front of a PNG. */
function ico(png: Buffer, size: number) {
  const header = Buffer.alloc(22)
  header.writeUInt16LE(1, 2) // an icon
  header.writeUInt16LE(1, 4) // with one picture
  header.writeUInt8(size, 6)
  header.writeUInt8(size, 7)
  header.writeUInt16LE(1, 10)
  header.writeUInt16LE(32, 12) // bits for each pixel
  header.writeUInt32LE(png.length, 14)
  header.writeUInt32LE(header.length, 18)

  return Buffer.concat([header, png])
}
