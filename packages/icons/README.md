# @docpine/icons

A plugin that makes the icons for phones, older browsers and installed sites from the one in your `public/` folder.

```bash
npm install @docpine/icons
```

```ts
import { icons } from "@docpine/icons"
import { defineConfig } from "@docpine/kit"

export default defineConfig({
  title: "Acme",
  site: "https://docs.example.com",
  plugins: [icons()],
})
```

Read more at [docpine.tbdh.dev/docs/plugins/icons](https://docpine.tbdh.dev/docs/plugins/icons).

Part of [Docpine](https://docpine.tbdh.dev), a docs framework for libraries and SDKs.
