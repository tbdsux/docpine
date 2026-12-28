import { expect, sites, test, url } from "./sites.ts"

for (const site of ["basic", "nested", "writing"] as const) {
  test(`every page of ${site} reads and links without scripts`, async ({ page }) => {
    const seen = new Set<string>()
    const queue = [url(site)]

    for (let next; (next = queue.shift());) {
      if (seen.has(next)) continue

      seen.add(next)
      const response = await page.goto(next)
      expect(response!.status(), next).toBe(200)
      await expect(page.locator("h1"), next).toHaveCount(1)
      const links = await page
        .locator("a[href]")
        .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href.replace(/#.*/, "").replace(/\/$/, "")))

      for (const link of links)
        if (link.startsWith(url(site).replace(/\/$/, "")))
          queue.push(link.endsWith(`:${sites[site].port}`) ? `${link}/` : link)

      const ids = await page
        .locator('a[href^="#"]')
        .evaluateAll((all) =>
          all.map((link) => link.getAttribute("href")!.slice(1)).filter((id) => !document.getElementById(id))
        )
      expect(ids, `links within ${next}`).toEqual([])
    }

    expect(seen.size).toBeGreaterThanOrEqual(12)
  })
}

test("tabs show every panel under its label, and controls that need scripts are hidden", async ({ page }) => {
  await page.goto(url("basic", "/guides/install"))

  for (const code of [
    "npm install longshore",
    "pnpm add longshore",
    "yarn add longshore",
    "await upload(file)",
    "longshore.Upload(file)",
  ])
    await expect(page.locator("pre", { hasText: code }).first()).toBeVisible()

  await expect(page.locator("p", { hasText: /^Python$/ }).first()).toBeVisible()

  for (const name of ["Search docs", "Copy code", "Copy Markdown", "Switch between light and dark"])
    await expect(page.getByRole("button", { name })).toHaveCount(0)

  await expect(page.getByRole("tab")).toHaveCount(0)
})

test("previews show the rendered component and its source", async ({ page }) => {
  await page.goto(url("basic", "/guides/previews"))
  await expect(page.getByRole("button", { name: "Open dialog" })).toBeVisible()
  await expect(page.locator("pre", { hasText: "export default function DialogBasic" })).toBeVisible()
  await expect(page.locator("pre", { hasText: '<Button variant="default" tabIndex={0}>' })).toBeVisible()
  await expect(page.getByRole("button", { name: "Edit this code" })).toHaveCount(0)
})

test("folders and accordions open, and the menu works", async ({ page, isMobile }) => {
  await page.goto(url("basic"))
  const answer = page.getByText("Yes, after a dropped connection.")
  await expect(answer).toBeHidden()
  await page.getByText("Does it resume?").click()
  await expect(answer).toBeVisible()
  const link = page.getByRole("navigation", { name: "Docs" }).getByRole("link", { name: "Install" })

  if (isMobile) {
    await expect(link).toBeHidden()
    await page.getByRole("button", { name: "Menu" }).click()
  }

  await expect(link).toBeVisible()
  await page.locator("summary", { hasText: "Guides" }).click()
  await expect(link).toBeHidden()
  await page.locator("summary", { hasText: "Guides" }).click()
  await link.click()
  await expect(page.getByRole("heading", { name: "Install", level: 1 })).toBeVisible()
})

test("colors follow the system", async ({ page }) => {
  const color = (name: string) =>
    page.locator("html").evaluate((html, name) => getComputedStyle(html).getPropertyValue(name), name)
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(url("basic"))
  const background = () => page.locator("html").evaluate((html) => getComputedStyle(html).backgroundColor)
  const light = [await background(), await color("--primary")]
  await page.emulateMedia({ colorScheme: "dark" })
  // The second one comes from the project's own theme.css, written with a `.dark` block.
  expect(await background()).not.toBe(light[0])
  expect(await color("--primary")).not.toBe(light[1])
})

test("redirects and missing pages work on a plain static host", async ({ page }) => {
  await page.goto(url("nested", "/install"))
  await expect(page).toHaveURL(url("nested", "/guides/install/"))
  expect((await page.goto(url("nested", "/nope")))!.status()).toBe(404)
  await page.getByRole("link", { name: "Go to the home page" }).click()
  await expect(page.getByRole("heading", { name: "Introduction" })).toBeVisible()
})

test("the header's links are in the menu on a small screen", async ({ page, isMobile }) => {
  await page.goto(url("features", "/blog"))

  if (isMobile) await page.getByRole("button", { name: "Menu" }).click()

  await page.getByRole("link", { name: "Changelog" }).click()
  await expect(page.getByRole("heading", { name: "Changelog" })).toBeVisible()
})

test("math, diagrams, tabs and the larger view of an image work", async ({ page }) => {
  await page.goto(url("writing", "/markdown"))
  await expect(page.locator("math mfrac").first()).toBeVisible()
  await expect(page.getByLabel("Diagram", { exact: true })).toBeVisible()
  await expect(page.getByText("Wrap the page in a")).toBeVisible()
  await expect(page.getByText("Use the plugin.")).toBeVisible()
  await expect(page.getByRole("complementary", { name: "Announcement" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Close announcement" })).toHaveCount(0)
  const large = page.locator(".image-zoom img")
  await expect(large).toBeHidden()
  await page.getByRole("button", { name: "Enlarge image: A wide drawing" }).click()
  await expect(large).toBeVisible()
  await page.getByRole("button", { name: "Close" }).click()
  await expect(large).toBeHidden()
})
