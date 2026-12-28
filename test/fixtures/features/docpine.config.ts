import { changelogFeed } from "@docpine/changelog-feed"
import { icons } from "@docpine/icons"
import { defineConfig } from "@docpine/kit"
import { structuredData } from "@docpine/structured-data"

export default defineConfig({
  title: "Acme",
  site: "https://acme.example.com/docs",
  image: "/share.png",
  projects: [
    { name: "sdk", title: "SDK", content: "./sdk", path: "/" },
    { name: "cli", title: "CLI", content: "./cli" },
  ],
  previews: ["./previews", "../neighbor/previews"],
  alias: { "next/link": "./shims/link.tsx" },
  blog: "./blog",
  changelog: ["./CHANGELOG.md"],
  registry: { files: ["./registry.json"], install: "@acme/{name}" },
  components: { Logo: "./components/logo.tsx" },
  feedback: { endpoint: "https://api.acme.example.com/feedback" },
  analytics: "./analytics.ts",
  ask: { endpoint: "https://api.acme.example.com/ask" },
  plugins: [icons(), changelogFeed(), structuredData()],
})
