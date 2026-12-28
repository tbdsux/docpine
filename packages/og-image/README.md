# @docpine/og-image

A plugin that draws a link preview image for every page, with [`@vercel/og`](https://www.npmjs.com/package/@vercel/og) or [Takumi](https://takumi.kane.tw).

```bash
npm install @docpine/og-image takumi-js
```

```ts
import { defineConfig } from "@docpine/kit"
import { ogImage } from "@docpine/og-image"

export default defineConfig({
  title: "Acme",
  site: "https://docs.example.com",
  plugins: [ogImage({ renderer: "takumi" })],
})
```

Read more at [docpine.tbdh.dev/docs/plugins/og-image](https://docpine.tbdh.dev/docs/plugins/og-image).

Part of [Docpine](https://docpine.tbdh.dev), a docs framework for libraries and SDKs.
