# @docpine/structured-data

A plugin that tells search engines what each page is, as JSON-LD.

```bash
npm install @docpine/structured-data
```

```ts
import { defineConfig } from "@docpine/kit"
import { structuredData } from "@docpine/structured-data"

export default defineConfig({
  title: "Acme",
  site: "https://docs.example.com",
  plugins: [structuredData()],
})
```

Read more at [docpine.tbdh.dev/docs/plugins/structured-data](https://docpine.tbdh.dev/docs/plugins/structured-data).

Part of [Docpine](https://docpine.tbdh.dev), a docs framework for libraries and SDKs.
