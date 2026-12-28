import { defineConfig } from "@docpine/kit"

export default defineConfig({
  title: "Longshore",
  description: "Typed, resumable uploads through your own server.",
  content: "./docs",
  site: process.env.TEST_SITE ?? "https://longshore.example.com",
  theme: "./theme.css",
  components: { Greeting: "./components/greeting.tsx" },
  links: [
    { title: "Guides", href: "/guides" },
    { title: "Old install", href: "/install" },
  ],
  repo: "https://github.com/tbdsux/longshore",
  redirects: { "/install": "/guides/install" },
  api: "./src/index.ts",
})
