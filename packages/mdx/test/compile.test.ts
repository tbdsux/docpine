import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { writeMarkdown } from "@docpine/core"
import { packageCommands } from "@docpine/mdx"
import { describe, expect, it } from "vitest"

import { createCache } from "../dist/cache.js"
import { project } from "./fixture.ts"

describe("pages", () => {
  it("imports only the components a page uses", async () => {
    const { compile } = await project()
    const code = await compile('<Callout>Hi</Callout>\n\n```ts\nconst Card = "<Card />"\n```\n')
    expect(code).toContain('from "ui/Callout"')
    expect(code).toContain('from "ui/CodeBlock"')
    expect(code).not.toContain("ui/Card")
  })
  it("leaves a component the page imports itself alone", async () => {
    const { compile } = await project()
    const code = await compile('import { Callout } from "./mine"\n\n<Callout>Hi</Callout>\n')
    expect(code).not.toContain("ui/Callout")
  })
  it("goes by the names a page declares, not by the words in its code", async () => {
    const { compile } = await project()
    const code = await compile(
      'import { x } from "./Callout"\nexport const title = "Card" // Steps\nexport const y = { Step: x }\n\n<Callout>Hi</Callout>\n<Card />\n<Steps><Step title="a">b</Step></Steps>\n'
    )

    for (const name of ["Callout", "Card", "Steps", "Step"]) expect(code, name).toContain(`from "ui/${name}"`)

    const own = await compile(
      'import Steps, { Card as Callout } from "./mine"\nimport * as Preview from "./preview"\nexport const { a: Card, ...Cards } = Steps, [Diagram = 1] = Cards\nexport function Step() {}\n\n<Callout /><Card /><Cards /><Diagram /><Steps /><Step /><Preview.Demo />\n'
    )
    expect(own).not.toContain('from "ui/')
  })
  it("has `<Tabs>` even when a page's code says the word", async () => {
    const { compile } = await project()
    const tabs = '<Tabs>\n<Tab title="One">\n\nHi\n\n</Tab>\n</Tabs>\n'
    expect(await compile(`export const title = "Tabs"\n\n${tabs}`)).toContain('labels: ["One"]')
    await expect(compile(`import { Tabs, Tab } from "./mine"\n\n${tabs}`)).resolves.not.toContain("ui/CodeTabs")
  })
  it("finds components inside expressions, and only there", async () => {
    const { compile, problems } = await project()
    expect(await problems('{"<Button>"} {1<Max}\n\n{/* <Gone /> */}\n\nexport const Max = 2\n')).toEqual([])
    expect(await problems("{[Card].map((Icon) => <Icon />)}\n\n{[1].map(({ Item }) => <Item.Part />)}\n")).toEqual([])
    const code = await compile(
      "{[1].map((key) => <Card key={key} />)}\n\n<Callout title={<Steps />} />\n\nexport const Demo = () => <Cards />\n\n<Demo />\n"
    )

    for (const name of ["Card", "Steps", "Cards"]) expect(code, name).toContain(`from "ui/${name}"`)

    expect(await problems("Text\n\n{[1].map(() => <Gone />)}\n")).toEqual([
      [3, expect.stringMatching(/<Gone> isn't a component/)],
    ])
  })
  it("puts the base path in front of links, in Markdown and JSX", async () => {
    const { compile } = await project()
    const code = await compile('[a](/x) <a href="/y">b</a>\n\n<Card title="c" href="/z" />\n')

    for (const url of ["/base/x", "/base/y", "/base/z"]) expect(code).toContain(`"${url}"`)
  })
  it("compiles plain Markdown, where braces are text", async () => {
    const { compile } = await project()
    expect(await compile("Use {this} and `that`.\n\n```js\na\n```\n", "md")).toContain("Use {this} and ")
  })
  it("keeps the raw HTML of plain Markdown, around what Docpine adds, and drops comments", async () => {
    const { compile, compiler, page } = await project()
    const text =
      '<!-- secret -->\n\n<details open>\n<summary>More</summary>\n\n> [!NOTE]\n> <a href="/x?a=1&amp;b=2">x</a><br>y<!-- secret -->\n\n```js\na\n```\n\n</details>\n'
    const code = await compile(text, "md")
    expect(code).toMatch(/_components\.details, \{\s+open: true,\s+children: \[[\s\S]*_components\.summary/)
    expect(code).toContain('href: "/base/x?a=1&b=2"')

    for (const name of ["Callout", "CodeBlock"]) expect(code, name).toContain(`from "ui/${name}"`)

    expect(code).not.toContain("secret")
    expect(writeMarkdown((await compiler.markdown(page(text, "md"))).value)).toBe(
      '<details open>\n<summary>More</summary>\n\n> **Note**\n>\n> <a href="/base/x?a=1&amp;b=2">x</a><br>y\n\n```js\na\n```\n\n</details>\n'
    )
  })
  it("says that a component needs an .mdx file, where plain Markdown would drop it", async () => {
    const { problems } = await project()
    expect(await problems('Text\n\n<Callout>Hi</Callout>\n\n<Preview name="a" />\n', "md")).toEqual([
      [3, "<Callout> is a component, and only .mdx files can hold those. Rename this file to use it"],
      [5, "<Preview> is a component, and only .mdx files can hold those. Rename this file to use it"],
    ])
    expect(await problems("`<Callout>` and Promise<Other> <!-- <Callout> -->\n", "md")).toEqual([])
  })
  it("runs the author's own remark and rehype plugins", async () => {
    const { compile } = await project(
      {},
      {
        remarkPlugins: [
          () => (tree: { children: object[] }) =>
            void tree.children.push({ type: "paragraph", children: [{ type: "text", value: "from remark" }] }),
        ],
        rehypePlugins: [
          () => (tree: { children: object[] }) =>
            void tree.children.push({
              type: "element",
              tagName: "hr",
              properties: { id: "from-rehype" },
              children: [],
            }),
        ],
      }
    )
    const code = await compile("Hi\n")
    expect(code).toContain("from remark")
    expect(code).toContain("from-rehype")
  })
})

describe("problems", () => {
  it("names a component that doesn't exist", async () => {
    const { problems } = await project()
    expect(await problems("Text\n\n<Calout />\n")).toEqual([
      [3, expect.stringMatching(/<Calout> isn't a component.*docpine\.config\.ts/)],
    ])
  })
  it("explains why a page can't pass a function to the browser", async () => {
    const { problems } = await project()
    expect(await problems("<button onClick={() => alert(1)}>a</button>\n")).toEqual([
      [1, expect.stringMatching(/`onClick`.*"use client"/)],
    ])
  })
  it("lets a prop such as `onDark` have a value that isn't a function", async () => {
    const { problems } = await project()
    expect(
      await problems(
        '<Card onDark />\n\n<Card onMode="auto" />\n\n<Card onLevel={-3} onSizes={["a"]} onSet={{ a: 1 }} />\n'
      )
    ).toEqual([])
    expect(await problems("Text\n\n<Card onOpen={open} />\n")).toEqual([[3, expect.stringMatching(/`onOpen`/)]])
  })
  it("doesn't need to know where a plugin's own element came from", async () => {
    const button = {
      type: "mdxJsxFlowElement",
      name: "button",
      children: [],
      attributes: [
        {
          type: "mdxJsxAttribute",
          name: "onClick",
          value: {
            type: "mdxJsxAttributeValueExpression",
            value: "go",
            data: {
              estree: {
                type: "Program",
                sourceType: "module",
                body: [{ type: "ExpressionStatement", expression: { type: "Identifier", name: "go" } }],
              },
            },
          },
        },
      ],
    }
    const { problems } = await project(
      {},
      { remarkPlugins: [() => (tree: { children: object[] }) => void tree.children.push(button)] }
    )
    expect(await problems("Hi\n")).toEqual([[undefined, expect.stringMatching(/`onClick`/)]])
  })
  it("reports every problem of a page at once", async () => {
    const { problems } = await project()
    const found = await problems(
      '```ts file="./gone.ts"\n```\n\n<Preview name="gone" />\n\n<TypeTable file="./gone.ts" type="A" />\n\n<TypeTable type="A" />\n'
    )
    expect(found.map(([line]) => line).sort()).toEqual([1, 4, 6, 8])
    expect(found.map(([, message]) => message).join("\n")).toMatch(/can't read the snippet file "\.\/gone\.ts"/)
  })
  it("points at the line of a type error in a sample", async () => {
    const { problems } = await project()
    expect(
      await problems("Text\n\n```ts twoslash\nconst fine = 1\nconst wrong: string = fine\n\nfine.nope\n```\n")
    ).toEqual([
      [5, "type error in the code sample: Type 'number' is not assignable to type 'string'. (TS2322)"],
      [7, "type error in the code sample: Property 'nope' does not exist on type '1'. (TS2339)"],
    ])
  })
})

describe("snippets", () => {
  const source =
    "import a from 'a'\n\n  // #region one\n  function one() {\n    // #region inner\n    return 1\n    // #endregion\n  }\n  // #endregion one\n"
  it("shows a file, or a region without its markers and indent", async () => {
    const { compiler, page } = await project({ "src/a.ts": source })
    const text = async (body: string) => writeMarkdown((await compiler.markdown(page(body))).value)
    expect(await text('```ts file="./src/a.ts#one"\n```\n')).toBe(
      '```ts title="src/a.ts"\nfunction one() {\n  return 1\n}\n```\n'
    )
    expect(await text('```ts file="./src/a.ts" title="Mine"\n```\n')).toContain('```ts title="Mine"\nimport a')
  })
  it("says when a region is missing or never ends", async () => {
    const { problems } = await project({ "a.py": "# region open\nx = 1\n" })
    expect(await problems('```py file="./a.py#gone"\n```\n')).toEqual([[1, 'no region "gone" in "./a.py"']])
    expect(await problems('```py file="./a.py#open"\n```\n')).toEqual([[1, 'region "open" in "./a.py" never ends']])
  })
})

describe("the Markdown copy", () => {
  it("has no JSX, and says what the components say", async () => {
    const { compiler, page } = await project({
      "previews/demo.tsx": "export default function Demo() {\n  return <b>hi</b>\n}\n",
    })
    const { value } = await compiler.markdown(
      page(
        'import X from "./x"\n\n<Callout type="warning">\n\nCareful with `this`.\n\n</Callout>\n\n<Steps>\n<Step title="First">\n\nDo it.\n\n</Step>\n</Steps>\n\n<Cards>\n  <Card title="Go" href="/go">There.</Card>\n</Cards>\n\n<CodeTabs>\n\n```ts\nts()\n```\n\n```py\npy()\n```\n\n</CodeTabs>\n\n<Preview name="demo" />\n\n```npm\nnpm install x\n```\n'
      )
    )
    expect(writeMarkdown(value)).toBe(
      "> **Warning**\n>\n> Careful with `this`.\n\n**First**\n\nDo it.\n\n- [Go](/base/go): There.\n\n```ts\nts()\n```\n\n```py\npy()\n```\n\n```tsx\nexport default function Demo() {\n  return <b>hi</b>\n}\n```\n\n```bash\nnpm install x\n```\n"
    )
  })
})

describe("the cache", () => {
  it("is used again until a file the page was made from changes", async () => {
    const { compiler, page, write, root } = await project({ "a.ts": "one()\n" })
    const cache = (await import("node:path")).join(root, "cache")
    const { createCompiler } = await import("@docpine/mdx")
    const make = () => {
      let runs = 0
      const next = createCompiler({
        root,
        previews: [root],
        components: () => new Map([["CodeBlock", "ui/CodeBlock"]]),
        linksKey: () => "",
        link: (_page, href) => ({ url: href }),
        cache,
        remarkPlugins: [
          function count() {
            return () => void runs++
          },
        ],
      })

      return { compile: () => next.compile(page('```ts file="./a.ts"\n```\n')), runs: () => runs }
    }

    void compiler
    const first = make()
    expect((await first.compile()).value).toContain("one")
    const second = make()
    expect((await second.compile()).value).toContain("one")
    expect(second.runs()).toBe(0)
    await write("a.ts", "two()\n")
    const third = make()
    expect((await third.compile()).value).toContain("two")
    expect(third.runs()).toBe(1)
    // Text shown as an error on purpose isn't a problem.
    const { problems } = await project()
    expect(await problems("```ts twoslash\n// @errors: 2322\nconst a: string = 1\n```\n")).toEqual([])
  })
})

describe("what a compiled page depends on", () => {
  it("includes which folder its previews came from", async () => {
    const files = {
      "one/demo.tsx": "export default () => <b>one</b>\n",
      "two/demo.tsx": "export default () => <b>two</b>\n",
    }
    const { root, page } = await project(files)
    const compile = async (...folders: string[]) => {
      const { createCompiler } = await import("@docpine/mdx")
      const compiler = createCompiler({
        root,
        previews: folders.map((folder) => path.join(root, folder)),
        components: () => new Map(["Preview", "TabPanel", "CodeBlock"].map((name) => [name, `ui/${name}`])),
        linksKey: () => "",
        link: (_page, href) => ({ url: href }),
        cache: path.join(root, "cache"),
      })

      return (await compiler.compile(page('<Preview name="demo" />\n'))).value
    }

    expect(await compile("one", "two")).toContain("one/demo.tsx")
    expect(await compile("two", "one")).toContain("two/demo.tsx")
  })
  it("tells two binary files apart", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "docpine-cache-"))
    const image = path.join(root, "a.png")
    let runs = 0
    const read = () => createCache(root).cached("key", () => Promise.resolve({ value: ++runs, deps: [image] }))
    // Neither is text, so both would read as the same two unknown characters.
    await writeFile(image, Buffer.from([0xff, 0xfe]))
    await read()
    await read()
    expect(runs).toBe(1)
    await writeFile(image, Buffer.from([0xfd, 0xfc]))
    await read()
    expect(runs).toBe(2)
  })
  it("has the files of its own samples, and not of another page's", async () => {
    const { compiler, page, root } = await project({
      "src/a.ts": 'export type { Deep } from "./deep"\nexport const a = 1\n',
      "src/deep.ts": "export type Deep = 1\n",
      "src/b.ts": "export const b = 1\n",
    })
    const deps = async (name: string) => {
      const sample = `\`\`\`ts twoslash\nimport { ${name} } from "./src/${name}"\nconsole.log(${name})\n\`\`\`\n`

      return (await compiler.compile(page(sample))).deps.map((dep) => path.relative(root, dep)).sort()
    }

    expect(await deps("a")).toEqual(["src/a.ts", "src/deep.ts"])
    expect(await deps("b")).toEqual(["src/b.ts"])
    // Read once in this session already, and a dependency all the same.
    expect(await deps("a")).toEqual(["src/a.ts", "src/deep.ts"])
  })
})

it("writes an npm command for each package manager", () => {
  const all = (command: string) => packageCommands(command).map(({ code }) => code)
  expect(all("npm install -D x")).toEqual(["npm install -D x", "pnpm add -D x", "yarn add -D x", "bun add -D x"])
  expect(all("npm i x --save-dev")).toEqual([
    "npm install x --save-dev",
    "pnpm add x -D",
    "yarn add x -D",
    "bun add x -D",
  ])
  expect(all("npx shadcn@latest add a")).toEqual([
    "npx shadcn@latest add a",
    "pnpm dlx shadcn@latest add a",
    "yarn dlx shadcn@latest add a",
    "bunx --bun shadcn@latest add a",
  ])
  expect(all("npm create docpine@latest my-docs -- --yes")).toEqual([
    "npm create docpine@latest my-docs -- --yes",
    "pnpm create docpine@latest my-docs --yes",
    "yarn create docpine@latest my-docs --yes",
    "bun create docpine@latest my-docs --yes",
  ])
  expect(all("npm install\nnpm run dev")).toEqual([
    "npm install\nnpm run dev",
    "pnpm install\npnpm run dev",
    "yarn install\nyarn run dev",
    "bun install\nbun run dev",
  ])
})
