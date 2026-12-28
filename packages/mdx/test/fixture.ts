import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { createPage } from "@docpine/core"
import { createCompiler, type CompilerOptions } from "@docpine/mdx"

export async function project(files: Record<string, string> = {}, options: Partial<CompilerOptions> = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "docpine-mdx-"))
  const write = async (name: string, text: string) => {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true })
    await writeFile(path.join(root, name), text)
  }

  for (const [name, text] of Object.entries(files)) await write(name, text)

  const names = [
    "Callout",
    "Diagram",
    "MarkdownImage",
    "Card",
    "Cards",
    "CodeBlock",
    "CodeTabs",
    "TabPanel",
    "TypeTable",
    "Preview",
    "PreviewDemo",
    "PreviewSlot",
    "Steps",
    "Step",
  ]
  const compiler = createCompiler({
    root,
    previews: [path.join(root, "previews")],
    components: () => new Map(names.map((name) => [name, `ui/${name}`])),
    linksKey: () => "",
    link: (_page, href) => ({ url: href.startsWith("/") ? `/base${href}` : href }),
    ...options,
  })
  const page = (text: string, format: "md" | "mdx" = "mdx", source: string | undefined = "docs/page.mdx") => {
    const plugins = compiler.pluginsOf({ source })

    return createPage({ path: "page", text, format, file: "docs/page.mdx", source, plugins }).page
  }

  return {
    root,
    write,
    compiler,
    page,
    compile: async (text: string, format?: "md" | "mdx") => (await compiler.compile(page(text, format))).value,
    problems: (text: string, format?: "md" | "mdx") =>
      compiler.compile(page(text, format)).then(
        () => [],
        (error: { problems?: { line?: number; message: string }[] }) => {
          if (!error.problems) throw error

          return error.problems.map(({ line, message }) => [line, message])
        }
      ),
  }
}
