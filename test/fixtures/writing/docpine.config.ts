import { defineConfig } from "@docpine/kit"
import { ogImage } from "@docpine/og-image"

export default defineConfig({
  title: "Quill",
  site: "https://quill.example.com/docs",
  banner: { text: "Quill 2 is out </script>", href: "/blog/post-12" },
  blog: "./blog",
  math: true,
  codeTheme: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
  plugins: [ogImage({ renderer: "takumi" })],
})
