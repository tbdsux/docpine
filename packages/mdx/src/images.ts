import { readFile } from "node:fs/promises"
import path from "node:path"

import { isInside } from "@docpine/core"

// A page's text is 768 pixels wide, and twice that on a sharp screen.
const widths = [640, 960, 1536]
const largest = 1920
const folder = "/assets/images"
const sized = /\/assets\/images(\/[^\s"',\\]+)\/([1-9]\d*)\.webp/

/** Where a smaller copy of an image in `public/` goes: `/assets/images/share.png/640.webp`. */
function sizedUrl(url: string, width: number) {
  // Spaces and commas mean something in `srcset`.
  const name = decodeURIComponent(url).split("/").map(encodeURIComponent).join("/").replaceAll("'", "%27")

  return `${folder}${name}/${width}.webp`
}

function publicFile(root: string, url: string) {
  const base = path.join(root, "public")

  try {
    const file = path.join(base, decodeURIComponent(url))

    return isInside(base, file) ? file : undefined
  } catch {
    return undefined
  }
}

/** The size of an image in `public/`, and the smaller copies to offer. Undefined for a file it can't read. */
export async function readImage(root: string, url: string) {
  const file = publicFile(root, url)

  if (!file) return undefined

  // It loads a native library, which a site without images doesn't need.
  const { default: sharp } = await import("sharp")

  try {
    const { format, pages = 1, autoOrient } = await sharp(file).metadata()
    const { width, height } = autoOrient
    // A drawing has no pixels to save on, and a resized animation would stop moving.
    const still = ["png", "jpeg", "webp"].includes(format) && pages === 1

    return {
      file,
      width,
      height,
      isDrawing: format === "svg",
      copies: still
        ? [...widths.filter((item) => item < width), Math.min(width, largest)].map((item) => ({
            url: sizedUrl(url, item),
            width: item,
          }))
        : [],
    }
  } catch {
    return undefined
  }
}

/** Every copy that a page's HTML asks for. */
export const findSizedImages = (html: string) => [...html.matchAll(new RegExp(sized, "g"))].map(([url]) => url)

/** Makes the copy at a URL from `readImage`. Undefined when the URL isn't one. */
export async function sizedImage(root: string, url: string) {
  const [match, source = "", width] = sized.exec(url) ?? []
  const file = match === url ? publicFile(root, source) : undefined
  const image = file && (await readFile(file).catch(() => undefined))

  if (!image) return undefined

  const { default: sharp } = await import("sharp")
  // Any file in public/ can be asked for. One that is an image but can't be resized is an error to show.
  const isImage = await sharp(image)
    .metadata()
    .then(
      () => true,
      () => false
    )

  if (!isImage) return undefined

  return sharp(image)
    .autoOrient()
    .resize({ width: Math.min(Number(width), largest), withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer()
}
