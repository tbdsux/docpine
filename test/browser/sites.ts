import path from "node:path"

import { expect, test as base } from "@playwright/test"

export const repo = path.resolve(import.meta.dirname, "../..")

/** The built sites the tests open. Ports are fixed so each worker knows them. */
export const sites = {
  basic: { fixture: "basic", port: 4310, base: "" },
  /** The same site below a path, as on GitHub Pages. */
  nested: { fixture: "basic", port: 4311, base: "/longshore/docs" },
  features: { fixture: "features", port: 4312, base: "/docs" },
  writing: { fixture: "writing", port: 4313, base: "/docs" },
}
export const url = (site: keyof typeof sites, at = "/") =>
  `http://localhost:${sites[site].port}${sites[site].base}${at}`

/** Fails a test when the page logs an error, which is how React reports hydration problems. */
export const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      page.on("console", (message) => {
        // The browser logs a 404 page's own status, and the failure a test asked for.
        const expected =
          /status of 404/.test(message.text()) ||
          message.location().url.startsWith("https://api.acme.example.com") ||
          // Firefox warns when the playground's editor redraws its cursor on scroll. CodeMirror does that, not our code.
          (/scroll-linked positioning effect/.test(message.text()) && page.url().includes("/guides/previews"))

        if (["error", "warning"].includes(message.type()) && !expected) errors.push(message.text())
      })
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
