import { changelogFeed } from "@docpine/changelog-feed"
import { icons } from "@docpine/icons"
import { ogImage } from "@docpine/og-image"
import { robots } from "@docpine/robots"
import { structuredData } from "@docpine/structured-data"
import { defineConfig } from "docpine"

export default defineConfig({
  title: "Docpine",
  description:
    "A docs framework for libraries and SDKs. You write Markdown, MDX and React, and it builds a static site that stays readable without JavaScript.",
  // Each has its own sidebar.
  projects: [
    {
      name: "docs",
      title: "Docs",
      content: "./content",
      path: "/",
      api: { entry: "../packages/docpine/src/index.ts", path: "docs/reference/api", title: "Exports" },
    },
    { name: "plugins", title: "Plugins", content: "./plugins", path: "/docs/plugins" },
  ],
  theme: "./theme.css",
  components: { Logo: "./components/logo.tsx", ProjectSwitcher: "./components/project-switcher.tsx" },
  site: "https://docpine.tbdh.dev",
  repo: "https://github.com/tbdsux/docpine",
  editUrl: "https://github.com/tbdsux/docpine/edit/main/docs/{path}",
  links: [
    { title: "Docs", href: "/docs" },
    { title: "Plugins", href: "/docs/plugins" },
  ],
  math: true,
  changelog: "../packages/docpine/CHANGELOG.md",
  plugins: [ogImage({ renderer: "takumi" }), icons(), robots(), changelogFeed(), structuredData()],
})
