import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import type { Page, SiteInfo } from "@docpine/kit"
import sharp from "sharp"
import { expect, it } from "vitest"

import { icons, type IconsOptions } from "../dist/index.js"

const tools = { markdown: () => Promise.resolve("") }

async function make(options?: IconsOptions, icon: string | undefined = "favicon.svg") {
  const root = await mkdtemp(path.join(tmpdir(), "docpine-icons-"))
  await mkdir(path.join(root, "public"))
  // A small, wide drawing: it has to stay sharp when it grows, and keep its shape.
  await writeFile(
    path.join(root, "public/favicon.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 8"><path d="M0 0h16v8H0z" fill="#f00"/></svg>'
  )
  const site = { title: "Acme", origin: "", base: "/docs", icon } as SiteInfo
  const page = { url: "/", frontmatter: { head: [{ meta: { name: "a", content: "b" } }] } } as unknown as Page
  const { files = {} } = (await icons(options).setup({ site, pages: [page], root })) || {}

  return { page, read: async (name: string) => Buffer.from(await files[name]!(tools)) }
}

const pixel = async (image: Buffer, x: number, y: number) => [
  ...(await sharp(image).ensureAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer()),
]

it("draws every size, in the middle and with a background where phones need one", async () => {
  const { read } = await make({ background: "#00ff00" })

  for (const [name, size] of [
    ["/icon-192.png", 192],
    ["/icon-512.png", 512],
    ["/icon-maskable.png", 512],
    ["/apple-touch-icon.png", 180],
  ] as const) {
    const image = await read(name)
    expect(await sharp(image).metadata(), name).toMatchObject({ format: "png", width: size, height: size })
    expect(await pixel(image, size / 2, size / 2), name).toEqual([255, 0, 0, 255])
    expect(await pixel(image, 0, 0), name).toEqual(/maskable|apple/.test(name) ? [0, 255, 0, 255] : [0, 0, 0, 0])
  }

  // The drawing is 8 high. If it were made large from a small picture, its edge would be a blur.
  const large = await read("/icon-512.png")
  expect([await pixel(large, 256, 126), await pixel(large, 256, 129)]).toEqual([
    [0, 0, 0, 0],
    [255, 0, 0, 255],
  ])
})

it("puts a PNG in an ICO file", async () => {
  const file = await (await make()).read("/favicon.ico")
  expect([file.readUInt16LE(2), file.readUInt16LE(4), file[6], file[7]]).toEqual([1, 1, 32, 32])
  const picture = file.subarray(file.readUInt32LE(18), file.readUInt32LE(18) + file.readUInt32LE(14))
  expect(await sharp(picture).metadata()).toMatchObject({ format: "png", width: 32, height: 32 })
})

it("links to them from each page, next to the page's own tags", async () => {
  const { page, read } = await make()
  expect(page.frontmatter.head).toEqual([
    { meta: { name: "a", content: "b" } },
    { link: { rel: "icon", href: "/docs/favicon.ico", sizes: "32x32" } },
    { link: { rel: "apple-touch-icon", href: "/docs/apple-touch-icon.png" } },
    { link: { rel: "manifest", href: "/docs/manifest.json" } },
  ])
  const manifest = JSON.parse((await read("/manifest.json")).toString())
  expect(manifest).toMatchObject({ name: "Acme", start_url: "/docs/", background_color: "#ffffff" })
  expect(manifest.icons.map(({ src }: { src: string }) => src)).toEqual([
    "/docs/icon-192.png",
    "/docs/icon-512.png",
    "/docs/icon-maskable.png",
  ])
})

it("needs a picture it can read", async () => {
  await expect(make({}, "favicon.ico")).rejects.toThrow("add favicon.svg")
  await expect(make({}, "")).rejects.toThrow("add favicon.svg")
})
