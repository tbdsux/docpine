# @docpine/robots

A plugin that writes `robots.txt`, with the sitemap and what crawlers may read.

```bash
npm install @docpine/robots
```

```ts
import { defineConfig } from "@docpine/kit"
import { robots } from "@docpine/robots"

export default defineConfig({
  title: "Acme",
  site: "https://docs.example.com",
  plugins: [robots()],
})
```

Read more at [docpine.tbdh.dev/docs/plugins/robots](https://docpine.tbdh.dev/docs/plugins/robots).

Part of [Docpine](https://docpine.tbdh.dev), a docs framework for libraries and SDKs.
