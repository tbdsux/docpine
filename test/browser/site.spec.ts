import type { Locator, Page } from "@playwright/test"

import { expect, test, url } from "./sites.ts"

/** Marks the document, so a full load, which makes a new one, shows. */
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { mark: number }).mark = 1))
const isSameDocument = (page: Page) => page.evaluate(() => (window as unknown as { mark?: number }).mark === 1)
const ready = (page: Page) =>
  page.waitForFunction(
    () =>
      document.documentElement.classList.contains("js") &&
      Object.keys(document.body).some((key) => key.startsWith("__react"))
  )
/** Whether the sticky header leaves an element in sight, once the page stops moving. */
const belowHeader = async (element: Locator) => {
  await element.page().waitForTimeout(100)

  return element.evaluate(
    (node) => node.getBoundingClientRect().top >= document.querySelector("header")!.getBoundingClientRect().bottom
  )
}

for (const site of ["basic", "nested"] as const)
  test(`links in ${site} change pages without a full load`, async ({ page, isMobile }) => {
    await page.goto(url(site))
    await ready(page)
    await mark(page)
    await page.getByRole("link", { name: "the install guide" }).click()
    await expect(page).toHaveURL(url(site, "/guides/install"))
    await expect(page.getByRole("heading", { name: "Install", level: 1 })).toBeVisible()
    await expect(page).toHaveTitle("Install – Longshore")

    if (isMobile) await page.getByRole("button", { name: "Menu" }).click()

    const docs = page.getByRole("navigation", { name: "Docs" })
    await expect(docs.getByRole("link", { name: "Install" })).toHaveAttribute("aria-current", "page")
    await docs.getByRole("link", { name: "Snippets" }).click()
    await expect(page.getByRole("heading", { name: "Snippets", level: 1 })).toBeVisible()

    // The menu doesn't stay over the page it opened.
    if (isMobile) await expect(docs).toBeHidden()

    await page.goBack()
    await expect(page.getByRole("heading", { name: "Install", level: 1 })).toBeVisible()
    expect(await isSameDocument(page)).toBe(true)
  })

for (const site of ["basic", "nested"] as const)
  test(`a link in ${site} to a page that moved goes straight to the new one`, async ({ page, isMobile }) => {
    await page.goto(url(site))
    await ready(page)
    await mark(page)

    if (isMobile) await page.getByRole("button", { name: "Menu" }).click()

    await page.getByRole("link", { name: "Old install" }).click()
    await expect(page).toHaveURL(url(site, "/guides/install"))
    await expect(page.getByRole("heading", { name: "Install", level: 1 })).toBeVisible()
    expect(await isSameDocument(page)).toBe(true)
  })

test("the next page doesn't start with the last page's tabs open", async ({ page }) => {
  await page.goto(url("basic", "/guides/install"))
  await ready(page)
  await page.locator("a[rel=next]").click()
  await page.getByRole("tab", { name: "Code" }).first().click()
  await page.locator('[data-preview="button-controls"]').getByLabel("label").fill("Changed")
  await page.locator("a[rel=next]").click()
  await expect(page.getByRole("heading", { name: "Snippets", level: 1 })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole("tab", { name: "Preview", selected: true })).toHaveCount(2)
  await expect(page.locator('[data-preview="button-controls"]').getByLabel("label")).toHaveValue("Save")
})

test("a link to a heading on another page scrolls to it", async ({ page }) => {
  await page.goto(url("basic"))
  await ready(page)
  await page.getByRole("link", { name: "regions" }).click()
  await expect(page).toHaveURL(url("basic", "/guides/snippets#regions"))
  await expect(page.locator("#regions")).toBeInViewport()
  expect(await belowHeader(page.locator("#regions"))).toBe(true)
})

test("the header doesn't cover what the keyboard moves to", async ({ page }) => {
  await page.goto(url("basic", "/guides/snippets"))
  await ready(page)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  const buttons = page.locator("main").getByRole("button", { name: "Copy code" })
  await page.keyboard.press("Tab")

  for (const button of (await buttons.all()).reverse()) {
    await button.focus()
    expect(await belowHeader(button)).toBe(true)
  }
})

test("a preview opens a Base UI dialog", async ({ page }) => {
  await page.goto(url("basic", "/guides/previews"))
  await ready(page)
  await page.getByRole("button", { name: "Open dialog" }).click()
  await expect(page.getByRole("dialog", { name: "Are you sure?" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("tab", { name: "Code" }).first().click()
  await expect(page.locator("pre", { hasText: "export default function DialogBasic" }).first()).toBeVisible()
})

test("controls change the preview and the code shown", async ({ page }) => {
  await page.goto(url("basic", "/guides/previews"))
  await ready(page)
  const preview = page.locator('[data-preview="button-controls"]')
  const button = preview.getByRole("tabpanel").getByRole("button").first()
  await preview.getByLabel("label").fill("Send {it}")
  await preview.getByLabel("variant").selectOption("outline")
  await preview.getByLabel("disabled").check()
  await preview.getByLabel("tabIndex").fill("2")
  await expect(button).toHaveText("Send {it}")
  await expect(button).toBeDisabled()
  await preview.getByRole("tab", { name: "Code" }).click()
  const code = preview.locator("pre")
  await expect(code).toContainText('<Button variant="outline" disabled tabIndex={2}>')
  await expect(code).toContainText('{"Send {it}"}')
  await preview.getByLabel("disabled").uncheck()
  await expect(code).toContainText('<Button variant="outline" tabIndex={2}>')
  // An empty field, or one with only a minus, isn't a number yet. The last one stays in use until there is another.
  const number = preview.getByLabel("tabIndex")
  await number.fill("")
  await expect(number).toHaveValue("")
  await expect(code).toContainText("tabIndex={2}")
  await number.pressSequentially("-3")
  await expect(number).toHaveValue("-3")
  await expect(code).toContainText("tabIndex={-3}")
  await number.fill("")
  await number.blur()
  await expect(number).toHaveValue("-3")
})

test("links that aren't pages of the site are left to the browser", async ({ page }) => {
  await page.goto(url("basic"))
  await ready(page)
  await page.evaluate(() =>
    document
      .querySelector("article")!
      .insertAdjacentHTML(
        "afterbegin",
        '<a id="odd" href="/%zz">Odd</a><svg width="100" height="20"><a href="/guides/install"><text id="drawn" y="15">Drawn</text></a></svg>'
      )
  )

  // An error on the way fails this test, as it does every one here.
  for (const id of ["#odd", "#drawn"]) await page.locator(id).hover()

  await page.locator("#drawn").click()
  await expect(page.getByRole("heading", { name: "Install", level: 1 })).toBeVisible()
})

test("pointing at a link loads its page early, but not the page that's open", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no hover")
  await page.goto(url("nested", "/guides/install"), { waitUntil: "networkidle" })
  await ready(page)
  const requests: string[] = []
  page.on("request", (request) => requests.push(request.url()))
  const docs = page.getByRole("navigation", { name: "Docs" })
  await docs.getByRole("link", { name: "Install" }).hover()
  await page.waitForTimeout(300)
  expect(requests).toEqual([])
  await docs.getByRole("link", { name: "Snippets" }).hover()
  await expect.poll(() => requests.length).toBeGreaterThan(0)
})

test("a closed playground loads none of its editor, and an open one runs edits", async ({ page, browserName }) => {
  const scripts: string[] = []
  page.on("request", (request) => scripts.push(request.url()))
  await page.goto(url("basic", "/guides/previews"), { waitUntil: "networkidle" })
  expect(scripts.filter((script) => script.includes("playground-editor"))).toEqual([])
  await page.getByRole("button", { name: "Edit this code" }).click()
  const playground = page.locator(".playground")
  await playground.getByRole("button", { name: "Clicked 0 times" }).click()
  await expect(playground.getByRole("button", { name: "Clicked 1 times" })).toBeVisible()
  expect(scripts.some((script) => script.includes("playground-editor"))).toBe(true)
  const editor = playground.getByRole("textbox", { name: "Code editor" })
  const replace = async (code: string) => {
    await editor.click()
    await page.keyboard.press("ControlOrMeta+a")
    await editor.fill(code)
  }

  await replace("export default () => <p>Edited {1 + 1}</p>")
  await expect(playground.getByText("Edited 2")).toBeVisible()
  await replace('import x from "lodash"\nexport default () => <p>{x}</p>')
  await expect(playground.getByRole("alert")).toContainText('can’t import "lodash"')

  // React logs an error it hands to a boundary, which the test would count as its own.
  if (browserName === "chromium") {
    await replace("export default () => <p")
    await expect(playground.getByRole("alert")).toContainText("Unexpected token")
  }
})

test("a language stays picked across tabs and pages", async ({ page }) => {
  await page.goto(url("basic", "/guides/install"))
  await ready(page)
  await page.getByRole("tab", { name: "Python" }).first().click()
  await expect(page.getByRole("tab", { name: "Python", selected: true })).toHaveCount(2)
  // Another group of tabs keeps its own choice.
  await expect(page.getByRole("tab", { name: "npm", exact: true, selected: true })).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole("tab", { name: "Python", selected: true })).toHaveCount(2)
  await page.getByRole("tab", { name: "Python" }).last().press("ArrowRight")
  await expect(page.getByRole("tab", { name: "Go", selected: true })).toBeFocused()
  await expect(page.locator("pre", { hasText: "longshore.Upload" })).toBeVisible()
})

test("search loads when it opens, and works by keyboard", async ({ page }) => {
  const requests: string[] = []
  page.on("request", (request) => requests.push(request.url()))
  await page.goto(url("nested"), { waitUntil: "networkidle" })
  expect(requests.filter((request) => /search\.json|\/search-/.test(request))).toEqual([])
  await ready(page)
  await page.keyboard.press("ControlOrMeta+k")
  const input = page.getByRole("combobox", { name: "Search docs" })
  await expect(input).toBeFocused()
  await input.fill("dropped conn")
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  await input.fill("snippets reg")
  await expect(page.getByRole("option")).toContainText(["Regions"])
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(url("nested", "/guides/snippets#regions"))
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+k")
  await input.fill("zzzzzz")
  await expect(page.getByText("Nothing found for “zzzzzz”.")).toBeVisible()
  // Enter also picks a word while someone writes Japanese, for one. Safari says so with a key code only.
  await input.fill("snippets")
  await expect(page.getByRole("option").first()).toBeVisible()

  for (const picking of [{ isComposing: true }, { keyCode: 229 }])
    await input.dispatchEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...picking })

  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("search opens before its code and index have loaded", async ({ page }) => {
  let release = () => {}

  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route(/search\.json|\/search-/, async (route) => {
    await released
    await route.continue()
  })
  await page.goto(url("nested"))
  await ready(page)
  await page.getByRole("button", { name: "Search docs" }).click()
  await expect(page.getByRole("combobox", { name: "Search docs" })).toBeFocused()
  await page.keyboard.type("snippets reg")
  await expect(page.getByText("Loading…")).toBeVisible()
  release()
  await expect(page.getByRole("option")).toContainText(["Regions"])
})

test("the theme toggle is remembered and doesn't flash", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(url("basic"))
  await ready(page)
  const background = () => page.locator("html").evaluate((html) => getComputedStyle(html).backgroundColor)
  const light = await background()
  await page.getByRole("button", { name: "Switch between light and dark" }).click()
  const dark = await background()
  expect(dark).not.toBe(light)
  await page.reload({ waitUntil: "commit" })
  await page.waitForSelector("body")
  expect(await background()).toBe(dark)
  await ready(page)
  await page.getByRole("button", { name: "Switch between light and dark" }).click()
  expect(await background()).toBe(light)
  expect(await page.evaluate(() => localStorage.getItem("docpine-theme"))).toBeNull()
})

test("the outline marks the heading being read", async ({ page, isMobile }) => {
  test.skip(isMobile, "the outline needs a wide screen")
  await page.goto(url("basic", "/guides/previews"))
  const outline = page.getByRole("navigation", { name: "On this page" })
  await expect(outline.getByRole("link", { name: "Dialog" })).toHaveAttribute("aria-current", "location")
  await outline.getByRole("link", { name: "Playground" }).click()
  await expect(outline.getByRole("link", { name: "Playground" })).toHaveAttribute("aria-current", "location")
})

test("the outline follows along under a theme without room above a heading", async ({ page, isMobile }) => {
  test.skip(isMobile, "the outline needs a wide screen")
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto(url("basic", "/guides/snippets"))
  await ready(page)
  await page.addStyleTag({ content: "main [id] { scroll-margin-top: 0 !important }" })
  const outline = page.getByRole("navigation", { name: "On this page" })
  const names = await outline.getByRole("link").allInnerTexts()
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await expect(outline.locator('[aria-current="location"]')).toHaveText(names.at(-1)!)
})

for (const height of [700, 1300])
  test(`the outline follows links and scrolling, down and back up, at ${height}px`, async ({ page, isMobile }) => {
    test.skip(isMobile, "the outline needs a wide screen")
    await page.setViewportSize({ width: 1440, height })
    await page.goto(url("basic", "/guides/snippets"))
    await ready(page)
    const links = page.getByRole("navigation", { name: "On this page" }).getByRole("link")
    const names = await links.allInnerTexts()
    const current = page.getByRole("navigation", { name: "On this page" }).locator('[aria-current="location"]')
    expect(names.length).toBeGreaterThan(2)

    // From the last to the first, then the last again, which can't get to the top of the screen.
    for (const name of [...names].reverse().concat(names.at(-1)!, names.at(-2)!)) {
      await links.getByText(name, { exact: true }).click()
      await expect(current).toHaveText(name)
      expect(await belowHeader(page.locator(":target"))).toBe(true)
    }

    await page.goBack()
    await expect(current).toHaveText(names.at(-1)!)

    // Every section gets its turn, in order, both ways.
    const scroll = async (to: "top" | "end") => {
      const seen: string[] = []

      for (let y = -1; y !== (y = await page.evaluate(() => scrollY)) || !seen.length;) {
        await page.mouse.wheel(0, to === "end" ? 15 : -15)
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        const name = await current.innerText()

        if (seen.at(-1) !== name) seen.push(name)
      }

      return seen
    }

    await page.mouse.move(700, 400)
    await scroll("top")
    expect(await scroll("end")).toEqual(names)
    expect(await scroll("top")).toEqual([...names].reverse())
  })

test("copy buttons copy what the block shows", async ({ page, browserName, context, isMobile }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard")
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(url("basic", "/guides/snippets"))
  await ready(page)
  const copied = () => page.evaluate(() => navigator.clipboard.readText())
  const block = (title: string) => page.locator("figure", { hasText: title }).last()
  await block("marked.ts").getByRole("button", { name: "Copy code" }).click()
  await expect.poll(copied).toBe("const one = 1\nconst two = 2\nconst now = 4")
  await page
    .locator("figure", { has: page.locator(".twoslash") })
    .getByRole("button", { name: "Copy code" })
    .click()
  await expect
    .poll(copied)
    .toBe('const retries: number = 3\nconst names = ["a", "b"].map((name) => name.toUpperCase())')

  if (isMobile) return

  await page.getByRole("button", { name: "Copy Markdown" }).click()
  await expect.poll(copied).toMatch(/^# Snippets\n/)
})

test("a copy button says when the browser doesn't let it copy", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) } })
  )
  await page.goto(url("basic", "/guides/snippets"))
  await ready(page)
  await page.getByRole("button", { name: "Copy code" }).first().click()
  await expect(page.getByRole("button", { name: "Couldn’t copy" })).toHaveCount(1)
})

test("types show on hover and on focus", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no hover")
  await page.goto(url("basic", "/guides/snippets"))
  const token = page.locator(".twoslash-hover", { hasText: "toUpperCase" })
  const popup = token.locator(".twoslash-popup-container")
  await expect(popup).toBeHidden()
  await token.hover()
  await expect(popup).toContainText("String.toUpperCase(): string")
  await page.mouse.move(0, 0)
  await expect(popup).toBeHidden()
  await token.focus()
  await expect(popup).toBeVisible()
})
