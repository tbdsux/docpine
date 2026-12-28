# @docpine/changelog-feed

A plugin that adds an RSS feed of new versions, made from your changelog.

```bash
npm install @docpine/changelog-feed
```

```ts
import { changelogFeed } from "@docpine/changelog-feed"
import { defineConfig } from "@docpine/kit"

export default defineConfig({
  title: "Acme",
  site: "https://docs.example.com",
  changelog: "./CHANGELOG.md",
  plugins: [changelogFeed()],
})
```

Read more at [docpine.tbdh.dev/docs/plugins/changelog-feed](https://docpine.tbdh.dev/docs/plugins/changelog-feed).

Part of [Docpine](https://docpine.tbdh.dev), a docs framework for libraries and SDKs.
