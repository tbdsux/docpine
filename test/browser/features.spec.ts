import { gzipSync } from "node:zlib"

import type { Page } from "@playwright/test"

import { expect, test, url } from "./sites.ts"

// The project picker has options too.
const results = (page: Page) => page.getByRole("listbox", { name: "Results" }).getByRole("option")

test("two projects share a site, and search covers one or both", async ({ page }) => {
  await page.goto(url("features"), { waitUntil: "networkidle" })
  const docs = page.getByRole("navigation", { name: "Docs" })
  await expect(docs.getByRole("link")).toHaveText(["Acme SDK", "Errors"])
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox", { name: "Search docs" }).fill("walrus")
  await expect(results(page)).toHaveCount(2)
  await page.getByRole("combobox", { name: "Search in" }).selectOption({ label: "CLI" })
  await expect(results(page)).toHaveText([/Acme CLI/])
  await page.keyboard.press("Escape")
  await page.locator("summary", { hasText: "SDK" }).click()
  await page.getByRole("link", { name: "CLI", exact: true }).click()
  await expect(page).toHaveURL(url("features", "/cli"))
  await expect(docs.getByRole("link")).toHaveText(["Acme CLI", "Deploy"])
  await expect(page.locator("details[name=docpine-menu]")).not.toHaveAttribute("open")
})

test("the blog lists posts newest first, and the changelog has every version", async ({ page }) => {
  await page.goto(url("features", "/blog"))
  await expect(page.locator("article h2")).toHaveText(["Second", "Hello"])
  await page.getByRole("link", { name: "Hello" }).click()
  await expect(page.getByText("Jan 5, 2026 · Ada")).toBeVisible()
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Changelog" }).click()
  await expect(page.locator("main h2")).toHaveText(["1.1.0", "1.0.0"])
  await expect(page.getByText("for flaky <Network> calls")).toBeVisible()
})

test("the blog has a feed that readers can find from any page", async ({ page }) => {
  await page.goto(url("features"))
  const link = page.locator('link[type="application/rss+xml"][href$="/blog/rss.xml"]')
  await expect(link).toHaveAttribute("title", "Acme blog")
  const response = await page.request.get(new URL((await link.getAttribute("href"))!, page.url()).href)
  expect(response.headers()["content-type"]).toContain("application/xml")
  const feed = await page.evaluate(
    (text) => {
      const xml = new DOMParser().parseFromString(text, "application/xml")
      const read = (parent: Element | Document, name: string) => parent.getElementsByTagName(name)[0]?.textContent

      return {
        error: read(xml, "parsererror"),
        title: read(xml, "title"),
        self: xml.getElementsByTagName("atom:link")[0]?.getAttribute("href"),
        items: [...xml.getElementsByTagName("item")].map((item) =>
          ["title", "link", "guid", "pubDate", "dc:creator", "description"].map((name) => read(item, name))
        ),
      }
    },
    await response.text()
  )
  const at = (post: string) => `https://acme.example.com/docs/blog/${post}`
  expect(feed).toEqual({
    error: undefined,
    title: "Acme blog",
    self: at("rss.xml"),
    items: [
      ["Second", at("second"), at("second"), "Tue, 10 Feb 2026 00:00:00 GMT", undefined, undefined],
      ["Hello", at("hello"), at("hello"), "Mon, 05 Jan 2026 00:00:00 GMT", "Ada", "The first post, for <you> & me."],
    ],
  })
  // A site without a blog has neither.
  await page.goto(url("basic"))
  await expect(link).toHaveCount(0)
  expect((await page.request.get(url("basic", "/blog/rss.xml"))).status()).toBe(404)
})

test("link previews show the page's image, or the site's", async ({ page }) => {
  const image = page.locator('meta[property="og:image"]')
  const card = page.locator('meta[name="twitter:card"]')
  await page.goto(url("features", "/blog/second"))
  await expect(image).toHaveAttribute("content", "https://cdn.acme.example.com/second.png")
  await expect(card).toHaveAttribute("content", "summary_large_image")
  await page.goto(url("features", "/blog/hello"))
  await expect(image).toHaveAttribute("content", "https://acme.example.com/docs/share.png")
  await page.goto(url("basic"))
  await expect(image).toHaveCount(0)
  await expect(card).toHaveCount(0)
  // This site has a plugin that draws them.
  await page.goto(url("writing", "/blog/post-12"))
  await expect(image).toHaveAttribute("content", "https://quill.example.com/docs/og/blog/post-12.png")
  const drawn = await page.request.get(url("writing", "/og/blog/post-12.png"))
  expect(drawn.headers()["content-type"]).toBe("image/png")
  expect((await drawn.body()).subarray(1, 4).toString()).toBe("PNG")
})

test("plugins add icons, a feed and a description for search engines", async ({ page }) => {
  await page.goto(url("features", "/blog/hello"))
  const get = (at: string) => page.request.get(new URL(at, url("features")).href)
  const href = (selector: string) => page.locator(selector).getAttribute("href")
  const icon = await get((await href('link[rel="apple-touch-icon"]'))!)
  expect([icon.status(), icon.headers()["content-type"]]).toEqual([200, "image/png"])
  const manifest = await (await get((await href('link[rel="manifest"]'))!)).json()
  expect(await Promise.all(manifest.icons.map(async ({ src }: { src: string }) => (await get(src)).status()))).toEqual([
    200, 200, 200,
  ])
  const feed = await (await get((await href('link[title="Acme changelog"]'))!)).text()
  expect(feed).toContain("<title>Acme 1.1.0</title>")
  const data = async () =>
    JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)["@graph"]
  expect(await data()).toMatchObject([
    { "@type": "BlogPosting", headline: "Hello", datePublished: "2026-01-05" },
    { "@type": "BreadcrumbList" },
  ])
  // It follows the reader to the next page, without a problem in the console.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Changelog" }).click()
  await expect(page.getByRole("heading", { name: "Changelog" })).toBeVisible()
  expect(await data()).toMatchObject([{ "@type": "BreadcrumbList", itemListElement: [{}, { name: "Changelog" }] }])
})

test("a component from the config replaces the built-in one", async ({ page }) => {
  await page.goto(url("features"))
  await expect(page.getByTestId("logo")).toHaveText("ACME")
})

test("the registry block has the command, the dependencies and the source", async ({ page }) => {
  await page.goto(url("features"), { waitUntil: "networkidle" })
  await expect(page.locator("pre", { hasText: "npx shadcn@latest add @acme/badge" })).toBeVisible()
  await page.getByRole("tab", { name: "pnpm" }).first().click()
  await expect(page.locator("pre", { hasText: "pnpm dlx shadcn@latest add @acme/badge" })).toBeVisible()
  await page.getByRole("tab", { name: "Manual" }).click()
  await expect(page.locator("pre", { hasText: "pnpm add class-variance-authority" })).toBeVisible()
  await expect(page.locator("pre", { hasText: "export function Badge()" })).toBeVisible()
})

test("feedback posts to the site owner's endpoint", async ({ page }) => {
  const sent: unknown[] = []
  let status = 500
  await page.route("https://api.acme.example.com/feedback", async (route) => {
    if (route.request().method() === "POST") sent.push(route.request().postDataJSON())

    await route.fulfill({
      status,
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
    })
  })
  await page.goto(url("features", "/errors"), { waitUntil: "networkidle" })
  await page.getByRole("button", { name: "No", exact: true }).click()
  await page.getByLabel(/Anything to add/).fill("More examples")
  await page.getByRole("button", { name: "Send" }).click()
  await expect(page.getByRole("alert")).toContainText("Try again")
  status = 204
  await page.getByRole("button", { name: "Send" }).click()
  await expect(page.getByText("Thanks for the feedback.")).toBeVisible()
  expect(sent.at(-1)).toEqual({ page: "/errors", helpful: false, comment: "More examples" })
  // The next page asks again.
  await page.getByRole("link", { name: "Acme SDK" }).first().click()
  await expect(page.getByText("Was this page helpful?")).toBeVisible()
})

test("analytics gets each page view and event once", async ({ page }) => {
  await page.goto(url("features"), { waitUntil: "networkidle" })
  await page.getByRole("link", { name: "Errors" }).first().click()
  await expect(page.getByRole("heading", { name: "Errors" })).toBeVisible()
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox", { name: "Search docs" }).fill("deploy")
  await results(page).first().click()
  await expect(page.getByRole("heading", { name: "Deploy" })).toBeVisible()
  const calls = () => page.evaluate(() => (window as unknown as { calls: object[] }).calls)
  await expect.poll(calls).toEqual([
    { type: "page", path: "/", title: "Acme SDK – Acme" },
    { type: "page", path: "/errors", title: "Errors – Acme" },
    { type: "search", query: "deploy", result: "/cli/commands/deploy" },
    { type: "page", path: "/cli/commands/deploy", title: "Deploy – Acme" },
  ])
})

test("Ask AI streams an answer and links to its pages", async ({ page }) => {
  await page.route("https://api.acme.example.com/ask", async (route) => {
    const lines = [
      { text: "Use `acme " },
      { sources: [{ title: "Deploy", url: "/cli/commands/deploy" }] },
      { text: "deploy`:\n\n```sh\nacme deploy\n```\n<img src=x onerror=alert(1)>" },
    ]
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
      // The last line can end with the answer.
      body: lines.map((line) => JSON.stringify(line)).join("\n"),
    })
  })
  const loaded: string[] = []
  page.on("request", (request) => loaded.push(request.url()))
  await page.goto(url("features"), { waitUntil: "networkidle" })
  expect(loaded.filter((request) => request.includes("ask-dialog"))).toEqual([])
  await page.getByRole("button", { name: "Ask AI" }).click()
  const dialog = page.getByRole("dialog", { name: "Ask AI" })
  await dialog.getByLabel("Your question").fill("How do I deploy?")
  await dialog.getByRole("button", { name: "Ask", exact: true }).click()
  await expect(dialog.locator("code")).toHaveText("acme deploy")
  await expect(dialog.locator("pre")).toHaveText("acme deploy")
  // An answer is text, whatever it says.
  await expect(dialog.getByText("<img src=x onerror=alert(1)>")).toBeVisible()
  await dialog.getByRole("link", { name: "Deploy" }).click()
  await expect(page).toHaveURL(url("features", "/cli/commands/deploy"))
})

test("Ask AI says why there is no answer", async ({ page }) => {
  await page.route("https://api.acme.example.com/ask", (route) =>
    route.request().postData()?.includes("refuse")
      ? route.fulfill({
          status: 200,
          headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
          body: '{"text":"Hm"}\n{"error":"This question can\'t be answered here."}\n',
        })
      : route.abort()
  )
  await page.goto(url("features"), { waitUntil: "networkidle" })
  await page.getByRole("button", { name: "Ask AI" }).click()
  const dialog = page.getByRole("dialog", { name: "Ask AI" })

  for (const [question, error] of [
    ["refuse", "This question can't be answered here."],
    ["fail", "The answer didn’t arrive. Try again."],
  ] as const) {
    await dialog.getByLabel("Your question").fill(question)
    await dialog.getByRole("button", { name: "Ask", exact: true }).click()
    await expect(dialog.getByRole("alert").last()).toHaveText(error)
  }
})

test("Ask AI stops listening once there is an error", async ({ page }) => {
  await page.addInitScript(() => {
    const send = window.fetch
    window.fetch = (input, init) =>
      String(input).startsWith("https://api.acme.example.com")
        ? Promise.resolve(
            new Response(
              new ReadableStream({
                start: (stream) => stream.enqueue(new TextEncoder().encode('{"error":"Not today."}\n')),
                cancel: () => void document.body.classList.add("stopped"),
              })
            )
          )
        : send(input, init)
  })
  await page.goto(url("features"), { waitUntil: "networkidle" })
  await page.getByRole("button", { name: "Ask AI" }).click()
  const dialog = page.getByRole("dialog", { name: "Ask AI" })
  await dialog.getByLabel("Your question").fill("Why?")
  await dialog.getByRole("button", { name: "Ask", exact: true }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Not today.")
  await expect(page.locator("body")).toHaveClass(/stopped/)
})

test("a site that doesn't set them up loads nothing for feedback, analytics or Ask AI", async ({ page }) => {
  const bodies: Promise<string>[] = []
  page.on("response", (response) => {
    if (response.url().endsWith(".js")) bodies.push(response.text())
  })
  await page.goto(url("basic", "/guides/install"), { waitUntil: "networkidle" })
  await expect(page.getByText("Was this page helpful?")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Ask AI" })).toHaveCount(0)
  const code = (await Promise.all(bodies)).join("")

  for (const text of ["Was this page helpful?", "pageView", "Ask AI"]) expect(code.includes(text), text).toBe(false)
})

test("a page with no live components stays near 100 KB of JavaScript", async ({ page }) => {
  for (const at of ["/", "/guides/install", "/guides/snippets", "/api/upload"]) {
    const files: Promise<Buffer>[] = []
    const count = (response: { url(): string; body(): Promise<Buffer> }) =>
      void (response.url().endsWith(".js") && files.push(response.body()))
    page.on("response", count)
    await page.goto(url("basic", at), { waitUntil: "networkidle" })
    page.off("response", count)
    const size = (await Promise.all(files)).reduce((sum, file) => sum + gzipSync(file).length, 0) / 1000
    console.log(`${at}: ${size.toFixed(1)} KB`)
    // Waku and React are about 88 KB of this.
    expect(size, at).toBeLessThan(100)
    expect(size, at).toBeGreaterThan(50)
    await page.goto("about:blank")
  }
})

test("a preview that is async renders on the server", async ({ page }) => {
  await page.goto(url("features", "/errors"))
  await expect(page.locator('[data-preview="async"] .preview-frame')).toHaveText("From the server")
})
