# ![Docpine: library docs that work with JavaScript off](.github/banner.svg)

A docs framework for libraries and SDKs. You write Markdown, MDX and React, and it builds a static site that stays
readable without JavaScript.

- **Readable without JS.** All content and navigation work with scripts turned off.
- **Small pages.** About 92 KB of compressed JavaScript on a page without live components. React and the router are 88 KB
  of that.
- **Markdown or MDX.** Write pages in `.md`, `.mdx` or both. There's nothing to set up.
- **React only.** Components and overrides are all React. There's no second component syntax to learn.
- **Made for library docs.** Live previews with prop controls, a playground, synced language tabs, types on hover, type
  tables and a generated API reference are built in.
- **No app to maintain.** A content folder and one config file are enough.

```bash
npm create docpine@latest my-docs
```

Read the docs at [docpine.tbdh.dev](https://docpine.tbdh.dev).

[`examples/latchkey`](examples/latchkey) is a whole site to learn from. It documents a small library for keyboard
shortcuts, with its own home page and theme.

## Packages

Most people install only `@docpine/kit`. The rest are split out so each part can be tested and used alone.

| Package                                                | What it does                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| [`@docpine/kit`](packages/kit)                         | Config, commands, page setup and everything that touches Waku    |
| [`@docpine/core`](packages/core)                       | Content loading, frontmatter, navigation, link checks and search |
| [`@docpine/mdx`](packages/mdx)                         | Markdown, MDX, code samples, previews, type tables, API pages    |
| [`@docpine/ui`](packages/ui)                           | The layout and the components for pages                          |
| [`@docpine/changelog-feed`](packages/changelog-feed)   | A plugin that adds an RSS feed of new versions                   |
| [`@docpine/icons`](packages/icons)                     | A plugin that makes every icon a site needs from one picture     |
| [`@docpine/og-image`](packages/og-image)               | A plugin that draws a link preview image for every page          |
| [`@docpine/robots`](packages/robots)                   | A plugin that writes `robots.txt`                                |
| [`@docpine/structured-data`](packages/structured-data) | A plugin that tells search engines what each page is             |
| [`create-docpine`](packages/create-docpine)            | Starts a new project                                             |

Only `packages/kit/src/waku` imports [Waku](https://waku.gg), so the engine can be replaced without rewriting the
rest. Its version is pinned, because Docpine runs it through `unstable_` APIs. Run every test before upgrading it.

## Develop

You need Node 22.15 or newer and pnpm.

```bash
pnpm install
```

```bash
pnpm build
```

| Command              | What it does                                                                       |
| -------------------- | ---------------------------------------------------------------------------------- |
| `pnpm dev:docs`      | Starts Docpine's own docs, in `docs/`. Run `pnpm build` after changing a package.  |
| `pnpm dev:example`   | Starts the example site, in `examples/latchkey`. Rebuild for it in the same way.   |
| `pnpm typecheck`     | Checks the types of the packages and tests                                         |
| `pnpm test`          | Runs the unit and command tests                                                    |
| `pnpm test:browser`  | Runs the browser tests, with JavaScript on and off. They build three sites first.  |
| `pnpm test:install`  | Packs the packages, then creates, installs, builds and opens a new project         |
| `pnpm lint`          | Checks for an empty line between blocks of logic. `pnpm lint --fix` adds them.     |
| `pnpm format`        | Formats the code                                                                   |

The test sites are in `test/fixtures`. `basic` is a small library, `features` turns on every site feature, `writing` uses
everything a page can hold, and `neighbor` is another package whose previews `features` shows.

## License

[MIT](LICENSE)
