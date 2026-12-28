import { expect, test, url } from "./sites.ts"

test("the sidebar has links, a line and a heading, and leaves out pages that ask for it", async ({ page }) => {
  await page.goto(url("writing"))
  const docs = page.getByRole("navigation", { name: "Docs" })
  await expect(docs.getByRole("listitem")).toHaveText(["Quill", "Markdown", "", "Elsewhere", "News", "Status", "Code"])
  await expect(docs.getByRole("link", { name: "News" })).toHaveAttribute("href", "/docs/blog")
  await expect(docs.getByRole("link", { name: "Status" })).toHaveAttribute("href", "https://status.example.com")
})

test("a page sets its own address, neighbors, outline and head tags", async ({ page }) => {
  await page.goto(url("writing"))
  await expect(page.locator('meta[name="keywords"]')).toHaveAttribute("content", "ink, paper")
  await expect(page.locator('link[rel="me"]')).toHaveAttribute("href", "https://social.example.com/@quill")
  await expect(page.locator('a[rel="next"]')).toHaveAttribute("href", "/docs/code")
  await page.goto(url("writing", "/code"))
  await expect(page.locator('a[rel="prev"]')).toHaveCount(0)
  await page.goto(url("writing", "/begin/here"))
  await expect(page.getByRole("heading", { name: "Moved" })).toBeVisible()
  await page.goto(url("writing", "/markdown"))
  // It goes down to level four, and has no heading that a closed tab could hide.
  await expect(page.getByRole("navigation", { name: "On this page" }).getByRole("link")).toHaveText([
    "Math",
    "Alerts",
    "Tabs",
    "Diagram",
    "Part",
    "Deep",
    "Images",
  ])
})

test("an unlisted page opens from a link, and nothing else leads to it", async ({ page }) => {
  await page.goto(url("writing", "/hidden"))
  await expect(page.getByText("with an axolotl")).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex")
  const read = async (at: string) => (await page.request.get(url("writing", at))).text()

  for (const at of ["/search.json", "/sitemap.xml", "/llms.txt", "/llms-full.txt", "/blog/rss.xml", "/blog.md"]) {
    const text = await read(at)
    expect(text, at).not.toMatch(/axolotl|Secret post|blog\/secret|blog\/tags|blog\/page/)
    // A draft isn't in a build at all.
    expect(text, at).not.toMatch(/pangolin|\/draft/)
  }

  // The home page has a link to it, which its own Markdown keeps.
  for (const at of ["/search.json", "/sitemap.xml", "/llms.txt"]) expect(await read(at), at).not.toContain("/hidden")

  // The blog shows ten posts at a time, and its Markdown has them all.
  expect((await read("/blog.md")).match(/^- /gm)).toHaveLength(12)
  // Out of the sidebar only, so everything else still has it.
  expect(await read("/search.json")).toContain("narwhal")
  expect(await read("/llms.txt")).toContain("/begin/here.md")
  expect((await page.request.get(url("writing", "/draft"))).status()).toBe(404)
})

test("tabs hold any content, and remember the choice", async ({ page }) => {
  await page.goto(url("writing", "/markdown"), { waitUntil: "networkidle" })
  const vue = page.getByText("Use the plugin.")
  await expect(page.getByText("Wrap the page in a")).toBeVisible()
  await expect(vue).toBeHidden()
  await page.getByRole("tab", { name: "Vue" }).click()
  await expect(vue).toBeVisible()
  await page.reload()
  await expect(vue).toBeVisible()
})

test("math, alerts and diagrams are drawn when the site is built", async ({ page }) => {
  await page.goto(url("writing", "/markdown"))
  await expect(page.locator("math")).toHaveCount(3)
  await expect(page.locator("aside", { hasText: "Mind the ink." })).toContainText("Warning")
  await expect(page.locator("aside", { hasText: "Dry it first." })).toContainText("Important")
  await expect(page.locator("blockquote")).toHaveText("[!NOTE] This one is a quote.")
  await expect(page.locator("figcaption", { hasText: "How ink gets there" })).toBeVisible()
  await expect(page.getByLabel("Who writes")).toBeVisible()
  const ids = await page.locator("[id]").evaluateAll((all) => all.map((element) => element.id))
  expect(new Set(ids).size).toBe(ids.length)
})

test("a diagram follows the page into dark mode", async ({ page }) => {
  await page.goto(url("writing", "/markdown"))
  const fill = () =>
    page
      .locator(".diagram .pele-node rect")
      .first()
      .evaluate((element) => getComputedStyle(element).fill)
  await page.emulateMedia({ colorScheme: "light" })
  const light = await fill()
  await page.emulateMedia({ colorScheme: "dark" })
  expect(await fill()).not.toBe(light)
})

test("an image loads in a size that fits, keeps its place, and opens larger", async ({ page }) => {
  await page.goto(url("writing", "/markdown"))
  const image = page.getByRole("img", { name: "A wide drawing" }).first()
  await image.scrollIntoViewIfNeeded()
  await expect(image).toHaveAttribute("width", "1600")
  await expect(image).toHaveAttribute("height", "900")
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => new URL(element.currentSrc).pathname))
    .toBe("/docs/assets/images/wide.png/960.webp")
  // Its file has a space in its name.
  const small = page.getByRole("img", { name: "A small, plain one" })
  await small.scrollIntoViewIfNeeded()
  await expect.poll(() => small.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(200)
  // A small one has nothing more to show, and a linked one already goes somewhere.
  await expect(page.getByRole("button", { name: /^Enlarge image/ })).toHaveCount(1)
  await page.getByRole("button", { name: "Enlarge image: A wide drawing" }).click()
  await expect(page.locator(".image-zoom img")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator(".image-zoom img")).toBeHidden()
})

test("code has line numbers, focused lines and levels, and copies without them", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(url("writing", "/code"), { waitUntil: "networkidle" })
  const block = page.locator("figure", { hasText: "const a = 1" })
  // The first number is the one that the block names.
  await expect(block.locator("pre")).toHaveCSS("counter-reset", "line 8")
  await block.getByRole("button", { name: "Copy code" }).click()
  expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe("const a = 1\nconst b = 2")
  await expect(page.locator(".line", { hasText: "quiet" })).toHaveCSS("filter", "grayscale(1)")
  await expect(page.locator(".line", { hasText: "loud" })).toHaveCSS("filter", "none")
  await expect(page.locator(".line.error")).toHaveText(/spilled/)
  await expect(page.locator(".line.warning")).toHaveText(/nearly empty/)
  // The playground's editor gets the theme's colors through these.
  expect(
    await page.locator("html").evaluate((html) => getComputedStyle(html).getPropertyValue("--code-keyword"))
  ).toContain("light-dark(")
})

test("two tabs with one name open one at a time", async ({ page }) => {
  await page.goto(url("writing", "/code"), { waitUntil: "networkidle" })
  const tabs = page.getByRole("tab", { name: "TypeScript" })
  await tabs.nth(1).click()
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true")
  await expect(page.locator("pre", { hasText: "written" })).toBeVisible()
  await expect(page.locator("pre", { hasText: "blank" })).toBeHidden()
  await tabs.nth(0).click()
  await expect(page.locator("pre", { hasText: "blank" })).toBeVisible()
})

test("a closed banner stays closed", async ({ page }) => {
  await page.goto(url("writing"), { waitUntil: "networkidle" })
  const banner = page.getByRole("complementary", { name: "Announcement" })
  await expect(banner.getByRole("link", { name: "Quill 2 is out </script>" })).toHaveAttribute(
    "href",
    "/docs/blog/post-12"
  )
  await banner.getByRole("button", { name: "Close announcement" }).click()
  await expect(banner).toBeHidden()
  await page.reload()
  await expect(page.getByRole("heading", { name: "Quill" })).toBeVisible()
  await expect(banner).toBeHidden()
})

test("the blog has pages, tags, several authors and a reading time", async ({ page }) => {
  await page.goto(url("writing", "/blog"), { waitUntil: "networkidle" })
  await expect(page.locator("article h2")).toHaveCount(10)
  await expect(page.locator("article", { hasText: "Post 12" }).last()).toContainText("Ada, Grace · 1 min read")
  await page.locator('a[rel="next"]').click()
  await expect(page).toHaveURL(url("writing", "/blog/page/2"))
  await expect(page.locator("article h2")).toHaveText(["Post 2", "Post 1"])
  await page.goto(url("writing", "/blog/post-3"), { waitUntil: "networkidle" })
  // The first spelling of a tag names it.
  await page.getByRole("list", { name: "Tags" }).getByRole("link", { name: "Release" }).click()
  await expect(page.getByRole("heading", { name: "Posts about Release" })).toBeVisible()
  await expect(page.locator("article h2")).toHaveText(["Post 12", "Post 3"])
  const feed = await (await page.request.get(url("writing", "/blog/rss.xml"))).text()
  expect(feed).toContain("<dc:creator>Ada</dc:creator>\n      <dc:creator>Grace</dc:creator>")
  expect(feed).toContain("<category>Deep dive</category>")
})
