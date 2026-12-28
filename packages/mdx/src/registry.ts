import { readFile } from "node:fs/promises"
import path from "node:path"

export type RegistryItem = {
  name: string
  type: string
  title?: string
  description?: string
  dependencies?: string[]
  devDependencies?: string[]
  registryDependencies?: string[]
  files?: { path: string; type: string; target?: string }[]
  cssVars?: Partial<Record<"theme" | "light" | "dark", Record<string, string>>>
  css?: CssRules
}

export type RegistryOptions = {
  /** The shadcn `registry.json` files, relative to the project. */
  files: string[]
  /**
   * What `shadcn add` gets, with `{name}` for the item, such as "@acme/{name}".
   * Defaults to the item's URL under the registry's `homepage`.
   */
  install?: string
}

type CssRules = { [selector: string]: string | CssRules }

/** Finds an item, with its source, in the project's registries. */
export async function readRegistryItem(root: string, options: RegistryOptions, name: string) {
  const deps: string[] = []

  for (const reference of options.files) {
    const file = path.resolve(root, reference)
    deps.push(file)
    const registry = JSON.parse(
      await readFile(file, "utf8").catch(() => {
        throw new Error(`can't read the registry "${reference}"`)
      })
    ) as { homepage?: string; items: RegistryItem[] }
    const item = registry.items.find((entry) => entry.name === name)

    if (!item) continue

    const sources = await Promise.all(
      (item.files ?? []).map(async (entry) => {
        const source = path.resolve(path.dirname(file), entry.path)
        deps.push(source)

        return {
          file: source,
          path: entry.target ?? entry.path,
          code: (await readFile(source, "utf8")).trimEnd(),
        }
      })
    )
    const target = options.install ?? `${(registry.homepage ?? "").replace(/\/$/, "")}/r/{name}.json`

    return {
      item,
      sources,
      deps,
      css: itemCss(item),
      command: `npx shadcn@latest add ${target.replaceAll("{name}", name)}`,
    }
  }

  throw new Error(`no registry item "${name}"`)
}

/** The CSS `shadcn add` would write for an item: its tokens, then its own rules. */
function itemCss({ cssVars = {}, css = {} }: RegistryItem) {
  const vars = (values: Record<string, string> = {}) =>
    Object.fromEntries(Object.entries(values).map(([name, value]) => [`--${name}`, value]))
  const rules: CssRules = {
    "@theme inline": vars(cssVars.theme),
    ":root": vars(cssVars.light),
    ".dark": vars(cssVars.dark),
    ...css,
  }
  const write = (body: CssRules, indent = ""): string =>
    Object.entries(body)
      .filter(([, value]) => typeof value === "string" || Object.keys(value).length)
      .map(([key, value]) =>
        typeof value === "string"
          ? `${indent}${key}: ${value};`
          : `${indent}${key} {\n${write(value, `${indent}  `)}\n${indent}}`
      )
      .join(indent ? "\n" : "\n\n")

  return write(rules)
}
