import { defineConfig, devices } from "@playwright/test"

const desktop = { viewport: { width: 1440, height: 900 } }

export default defineConfig({
  testDir: "test/browser",
  globalSetup: "./test/browser/setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { actionTimeout: 5_000, contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "desktop", testMatch: /(site|features|writing|a11y)\.spec\.ts/, use: desktop },
    { name: "mobile", testMatch: /(site|a11y)\.spec\.ts/, use: { ...devices["Pixel 7"] } },
    { name: "desktop-no-js", testMatch: /no-js\.spec\.ts/, use: { ...desktop, javaScriptEnabled: false } },
    { name: "mobile-no-js", testMatch: /no-js\.spec\.ts/, use: { ...devices["Pixel 7"], javaScriptEnabled: false } },
    // Playwright's Firefox doesn't start on every macOS version, so only CI runs it.
    ...(process.env.CI
      ? [{ name: "firefox", testMatch: /site\.spec\.ts/, use: { ...devices["Desktop Firefox"], ...desktop } }]
      : []),
    { name: "webkit", testMatch: /site\.spec\.ts/, use: { ...devices["Desktop Safari"], ...desktop } },
    { name: "dev", testMatch: /dev\.spec\.ts/, use: desktop },
  ],
})
