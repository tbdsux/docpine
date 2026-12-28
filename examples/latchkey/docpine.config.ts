import { defineConfig } from "@docpine/kit"

export default defineConfig({
  title: "Latchkey",
  description: "Keyboard shortcuts for React: a hook, a component that shows the keys, and a recorder.",
  site: "https://latchkey.example.com",
  image: "/share.png",
  theme: "./theme.css",
  repo: "https://github.com/tbdsux/docpine/tree/main/examples/latchkey",
  editUrl: "https://github.com/tbdsux/docpine/edit/main/examples/latchkey/{path}",
  links: [{ title: "Docs", href: "/guides/install", section: "/guides" }],
  components: {
    Footer: "./components/footer.tsx",
    Landing: "./components/landing.tsx",
    Logo: "./components/logo.tsx",
  },
  // The docs import the library by the name its users do.
  alias: { "@latchkey/react": "./src/index.ts" },
  api: "./src/index.ts",
  blog: "./blog",
  changelog: "./CHANGELOG.md",
  redirects: { "/guides": "/guides/install" },
})
