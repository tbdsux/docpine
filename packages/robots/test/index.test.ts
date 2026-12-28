import type { SiteInfo } from "@docpine/kit"
import { expect, it } from "vitest"

import { robots, type RobotsOptions } from "../dist/index.js"

const write = async (options?: RobotsOptions, site: Partial<SiteInfo> = {}) => {
  const info = { title: "A", origin: "https://a.dev", base: "", ...site } as SiteInfo
  const { files = {} } = (await robots(options).setup({ site: info, pages: [], root: "" })) || {}

  return files["/robots.txt"]!({ markdown: () => Promise.resolve("") })
}

it("lets everyone in and names the sitemap, unless told otherwise", async () => {
  expect(await write()).toBe("User-agent: *\nAllow: /\n\nSitemap: https://a.dev/sitemap.xml\n")
  // Without an address, the site has no sitemap.
  expect(await write({}, { origin: "" })).toBe("User-agent: *\nAllow: /\n")
  expect(await write({ disallow: ["/drafts", "/old"] })).toContain(
    "User-agent: *\nDisallow: /drafts\nDisallow: /old\n\n"
  )
})

it("keeps out the crawlers that train AI models, and no others", async () => {
  const text = await write({ aiTraining: false })
  expect(text).toContain("User-agent: *\nAllow: /\n\nUser-agent: GPTBot\n")
  expect(text).toContain("User-agent: CCBot\nDisallow: /\n\nSitemap:")
  expect(text).not.toMatch(/SearchBot|-User/)
})

it("says when the file would do nothing", async () => {
  await expect(write({}, { base: "/docs" })).rejects.toThrow("put the rules in https://a.dev/robots.txt")
  await expect(write({ disallow: ["drafts"] })).rejects.toThrow('`disallow` has "drafts"')
})
