# Docpine

A docs framework for libraries and SDKs. You write MDX and React, and it builds a static site that stays readable
without JavaScript.

- **Readable without JS.** All content and navigation work with scripts turned off.
- **Small pages.** About 92 KB of compressed JavaScript on a page without live components. React and the router are 88 KB
  of that.
- **React only.** Pages, components and overrides are all React. There's no second component syntax to learn.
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

Most people install only `docpine`. The rest are split out so each part can be tested and used alone.

| Package                                                | What it does                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| [`docpine`](packages/docpine)                          | Config, commands, page setup and everything that touches Waku    |
| [`@docpine/core`](packages/core)                       | Content loading, frontmatter, navigation, link checks and search |
| [`@docpine/mdx`](packages/mdx)                         | MDX, highlighting, snippets, previews, type tables, API pages    |
| [`@docpine/ui`](packages/ui)                           | The layout and the components for pages                          |
| [`@docpine/changelog-feed`](packages/changelog-feed)   | A plugin that adds an RSS feed of new versions                   |
| [`@docpine/icons`](packages/icons)                     | A plugin that makes every icon a site needs from one picture     |
| [`@docpine/og-image`](packages/og-image)               | A plugin that draws a link preview image for every page          |
| [`@docpine/robots`](packages/robots)                   | A plugin that writes `robots.txt`                                |
| [`@docpine/structured-data`](packages/structured-data) | A plugin that tells search engines what each page is             |
| [`create-docpine`](packages/create-docpine)            | Starts a new project                                             |

Only `packages/docpine/src/waku` imports [Waku](https://waku.gg), so the engine can be replaced without rewriting the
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
| `pnpm deploy:docs`   | Builds the docs and puts them online. See [Deploy the docs](#deploy-the-docs).     |

The test sites are in `test/fixtures`. `basic` is a small library, `features` turns on every site feature, `writing` uses
everything a page can hold, and `neighbor` is another package whose previews `features` shows.

## Release

All packages share one version.

1. Add a changeset with your change: `pnpm changeset`.
2. Run `pnpm changeset version`, and commit what it writes.
3. Push a tag for that version, such as `v0.1.0`. The release workflow tests it again, publishes to npm and
   [deploys the docs](#deploy-the-docs).

The workflow uses npm's trusted publishing, which can be set up only for a package that exists. Publish the first version
by hand with `pnpm release`, which builds the packages first. Then add the workflow as a trusted publisher to each
package on npmjs.com.

## Deploy the docs

[docpine.tbdh.dev](https://docpine.tbdh.dev) is a Cloudflare Worker that only serves files. Its settings are in
[`docs/wrangler.jsonc`](docs/wrangler.jsonc).

The [docs workflow](.github/workflows/docs.yml) builds and deploys `docs/`. It runs at the end of each release, so the
site describes the version on npm. A push to `main` doesn't deploy. To fix a page between releases, run **Docs** from the
Actions tab, which deploys `main` as it is, unreleased changes included.

Set it up once, before the first release:

1. In Cloudflare, [create an API token](https://dash.cloudflare.com/profile/api-tokens) from the **Edit Cloudflare
   Workers** template. Limit it to the account and to the `tbdh.dev` zone.
2. Save the token and the account's ID as secrets of the GitHub repository. Each command asks for the value:

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   ```

   ```bash
   gh secret set CLOUDFLARE_ACCOUNT_ID
   ```

The first deploy creates the Worker, the DNS record and the certificate.

To deploy from your own computer, you need Node 22.19 or newer. Sign in with
`pnpm --filter @docpine/docs exec wrangler login`, then run `pnpm deploy:docs`. To go back to an earlier version, run
`pnpm --filter @docpine/docs exec wrangler rollback`.

## License

[MIT](LICENSE)
