import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

import { slash } from "@docpine/core"
import { hasDefaultExport } from "@docpine/mdx"

// Every component Docpine ships, which `components` can replace and `eject` can copy.
const names = [
  "Accordion",
  "AskAi",
  "Banner",
  "BlogIndex",
  "Breadcrumbs",
  "Callout",
  "Card",
  "Cards",
  "CodeBlock",
  "CodeTabs",
  "CopyPage",
  "Diagram",
  "Feedback",
  "FileTree",
  "Footer",
  "Head",
  "Header",
  "Logo",
  "MarkdownImage",
  "NotFound",
  "OnThisPage",
  "PageFooter",
  "PageHeader",
  "Playground",
  "Preview",
  "PreviewDemo",
  "PreviewSlot",
  "ProjectSwitcher",
  "Search",
  "Sidebar",
  "Step",
  "Steps",
  "TabPanel",
  "ThemeToggle",
  "TypeTable",
]

/** `CodeTabs` lives in `code-tabs`. */
export const fileName = (name: string) => name.replace(/(?<=.)([A-Z])/g, "-$1").toLowerCase()

export const builtins = new Map(names.map((name) => [name, `@docpine/ui/${fileName(name)}`]))

/** The path of a module in Docpine's packages, found from here because a project can't see them. */
export const uiFile = (specifier: string) => slash(fileURLToPath(import.meta.resolve(specifier)))

export const componentPrefix = "virtual:docpine/component/"

/** What `<Feedback>`, `<AskAi>` and `<Banner>` become on a site that doesn't set them up, so their code isn't sent. */
export const emptyModule = "export default function Off() { return null }"

/** The module behind a component: the project's own file, or the one Docpine ships. */
export async function componentModule(name: string, overrides: Record<string, string>) {
  const own = overrides[name]

  if (!own) {
    const builtin = builtins.get(name)

    if (!builtin) throw new Error(`there is no component "${name}"`)

    return `export { ${name} as default } from ${JSON.stringify(uiFile(builtin))}`
  }

  const isDefault = hasDefaultExport(await readFile(own, "utf8"), own)

  return `export { ${isDefault ? "default" : `${name} as default`} } from ${JSON.stringify(slash(own))}`
}
