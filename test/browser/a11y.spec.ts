import AxeBuilder from "@axe-core/playwright"

import { expect, test, url } from "./sites.ts"

const pages = [
  ["basic", "/"],
  ["basic", "/guides/install"],
  ["basic", "/guides/previews"],
  ["basic", "/guides/snippets"],
  ["basic", "/api/upload"],
  ["basic", "/404"],
  ["features", "/"],
  ["features", "/blog"],
  ["features", "/changelog"],
  ["writing", "/markdown"],
  ["writing", "/blog"],
  ["writing", "/blog/post-12"],
] as const

for (const colorScheme of ["light", "dark"] as const)
  for (const [site, at] of pages)
    test(`${site} ${at} has no accessibility problems in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(url(site, at), { waitUntil: "networkidle" })
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(
        violations.map(({ id, nodes }) => [
          id,
          nodes.slice(0, 3).map((node) => `${node.html.slice(0, 160)} ${node.failureSummary?.slice(0, 220)}`),
        ])
      ).toEqual([])
    })

for (const colorScheme of ["light", "dark"] as const)
  test(`an open playground has no accessibility problems in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.goto(url("basic", "/guides/previews"), { waitUntil: "networkidle" })
    await page.getByRole("button", { name: "Edit this code" }).click()
    const editor = page.getByRole("textbox", { name: "Code editor" })
    await editor.click()
    // Its search panel and suggestions have colors of their own.
    await page.keyboard.press("ControlOrMeta+f")
    await expect(page.locator(".cm-search")).toBeVisible()
    await page.keyboard.press("Escape")
    await page.keyboard.press("ControlOrMeta+End")
    // The keyword puts the most demanding color on the active line.
    await page.keyboard.type("\nif (Coun")
    await expect(page.locator(".cm-tooltip-autocomplete")).toBeVisible()
    const color = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((element) => getComputedStyle(element).backgroundColor)
    expect(await color(".cm-gutters")).toBe(await color(".cm-editor"))
    const { violations } = await new AxeBuilder({ page }).include(".playground").analyze()
    expect(
      violations.map(({ id, nodes }) => [
        id,
        nodes.slice(0, 5).map((node) => `${node.html.slice(0, 160)} ${node.failureSummary?.slice(0, 220)}`),
      ])
    ).toEqual([])
  })

test("open dialogs have no accessibility problems", async ({ page }) => {
  await page.goto(url("features"), { waitUntil: "networkidle" })
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox", { name: "Search docs" }).fill("walrus")
  await expect(page.getByRole("listbox", { name: "Results" }).getByRole("option").first()).toBeVisible()
  expect(
    (await new AxeBuilder({ page }).include("dialog").analyze()).violations.map(({ id, nodes }) => [id, nodes[0]!.html])
  ).toEqual([])
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Ask AI" }).click()
  await expect(page.getByRole("dialog", { name: "Ask AI" })).toBeVisible()
  expect(
    (await new AxeBuilder({ page }).include("dialog").analyze()).violations.map(({ id, nodes }) => [id, nodes[0]!.html])
  ).toEqual([])
})

test("the page works from the keyboard, starting with a way past the navigation", async ({ page, isMobile }) => {
  await page.goto(url("basic", "/guides/install"), { waitUntil: "networkidle" })
  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused()

  if (isMobile) {
    await page.keyboard.press("Tab")
    await page.keyboard.press("Enter")
    await expect(page.getByRole("navigation", { name: "Docs" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("navigation", { name: "Docs" })).toBeHidden()

    return
  }

  const folder = page.locator("summary", { hasText: "Guides" })
  await folder.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("navigation", { name: "Docs" }).getByRole("link", { name: "Snippets" })).toBeHidden()
})
