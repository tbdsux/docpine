import path from "node:path"

import { createPage, writeMarkdown } from "@docpine/core"
import { apiPages, checkServerComponent, readPreview } from "@docpine/mdx"
import { describe, expect, it } from "vitest"

import { project } from "./fixture.ts"

const preview = `"use client"

import { Button } from "./button"

export const controls = {
  size: ["sm", "lg"],
  label: "Save",
  count: 3,
  busy: false,
} as const

export default function Demo({ size, label: text, count, busy }: Props) {
  const title = text + count
  return (
    <Button size={size} title={title} busy={busy} n={{ count: count }}>
      {text}
    </Button>
  )
}
`

describe("previews", () => {
  it("shows the code with the controls' values in place", async () => {
    const { root } = await project({ "previews/demo.tsx": preview })
    const { code, controls, slots, imports } = await readPreview(
      [path.join(root, "none"), path.join(root, "previews")],
      "demo"
    )
    expect(controls).toEqual({
      size: { type: "choice", default: "sm", options: ["sm", "lg"] },
      label: { type: "text", default: "Save" },
      count: { type: "number", default: 3 },
      busy: { type: "boolean", default: false },
    })
    expect(imports).toEqual(["./button"])
    expect(code).toBe(`"use client"

import { Button } from "./button"

export default function Demo() {
  const title = "Save" + 3
  return (
    <Button size="sm" title={title} busy n={{ count: 3 }}>
      Save
    </Button>
  )
}`)
    // Each slot covers exactly its own text, after everything that was cut out.
    expect(slots.map((slot) => [slot.control, code.slice(slot.start, slot.end)])).toEqual([
      ["label", '"Save"'],
      ["count", "3"],
      ["size", ' size="sm"'],
      ["busy", " busy"],
      ["count", "3"],
      ["label", "Save"],
    ])
  })
  it("writes out spread props, for arrow functions too", async () => {
    const { root } = await project({
      "previews/demo.tsx":
        'export const controls = { a: "x", b: true }\nconst Demo = (props) => <Button {...props}>{props.a}</Button>\nexport default Demo\n',
    })
    const { code } = await readPreview([path.join(root, "none"), path.join(root, "previews")], "demo")
    expect(code).toBe('const Demo = () => <Button a="x" b>x</Button>\nexport default Demo')
  })
  it("writes out a shorthand property, which has no place for a value", async () => {
    const { root } = await project({
      "previews/demo.tsx":
        "export const controls = { count: 3 }\nexport default ({ count }) => <Chart data={{ count, count: count }} />\n",
    })
    const { code, slots } = await readPreview([path.join(root, "previews")], "demo")
    expect(code).toBe("export default () => <Chart data={{ count: 3, count: 3 }} />")
    expect(slots.map((slot) => code.slice(slot.start, slot.end))).toEqual(["3", "3"])
  })
  it("reads only the `controls` a preview exports", async () => {
    const read = async (source: string) => {
      const { root } = await project({ "previews/demo.tsx": source })

      return readPreview([path.join(root, "previews")], "demo")
    }

    const local = "const controls = useControls()\nexport default () => <Panel {...controls} />"
    expect(await read(local)).toMatchObject({ code: local, controls: {} })

    for (const line of [
      "export const sizes = [1], controls = { a: 1 }",
      "export const controls = { a: 1 }, sizes = [1]",
    ])
      expect(await read(`${line}\nexport default ({ a }) => <p>{a}{sizes}</p>\n`)).toMatchObject({
        code: "export const sizes = [1]\nexport default () => <p>{1}{sizes}</p>",
        controls: { a: { default: 1 } },
      })
  })
  it("rejects a control it can't show an input for", async () => {
    const { root } = await project({
      "previews/demo.tsx": "export const controls = { onClick: () => {} }\nexport default () => null\n",
    })
    await expect(readPreview([path.join(root, "none"), path.join(root, "previews")], "demo")).rejects.toThrow(
      /control "onClick" must be text, a number/
    )
  })
})

describe("shown code", () => {
  const files = {
    "previews/wrap.tsx": "export default () => <Block />\n",
    "blocks/block.tsx":
      'import { X } from "icons"\nimport { cva } from "cva"\nimport { cn } from "@/lib/utils"\nexport const Block = () => <X />\n',
    "registry.json": JSON.stringify({
      items: [
        {
          name: "block",
          type: "registry:block",
          dependencies: ["cva@^1"],
          files: [{ path: "blocks/block.tsx", type: "registry:block" }],
        },
      ],
    }),
  }
  it("can be another file, in the versions the site makes of it", async () => {
    const { compiler, compile, page } = await project(files, {
      registry: { files: ["registry.json"], install: "@acme/{name}" },
      showCode: (code) =>
        code.includes("icons")
          ? {
              sync: "icons",
              versions: { Lucide: code.replace("icons", "lucide-react"), Tabler: code.replace("icons", "tabler") },
            }
          : code,
    })
    const code = await compile('<Preview name="wrap" source="./blocks/block.tsx" />\n')
    expect(code).toMatch(/labels: \["Lucide", "Tabler"\]/)
    expect(code).toContain("tabler")
    const text = writeMarkdown(
      (
        await compiler.markdown(
          page('<Preview name="wrap" source="./blocks/block.tsx" />\n\n<RegistryInstall name="block" />\n')
        )
      ).value
    )
    expect(text).toContain('```tsx\nimport { X } from "lucide-react"')
    // The item doesn't list the icon package, because `shadcn add` installs it.
    expect(text).toContain("npm install cva@^1 lucide-react\n")
    expect(text).not.toContain("tabler")
  })
})

it("installs the packages a registry item's files import, and nothing else", async () => {
  const { compiler, page } = await project(
    {
      "ui/block.tsx":
        'import * as React from "react"\nimport { cn } from "./utils"\nimport { x } from "../shared"\nimport "../styles.css"\nimport { readFile } from "node:fs/promises"\nimport { Dialog } from "@base-ui/react/dialog"\nimport type { Column } from "@tanstack/table"\nimport { cva } from "cva"\n\nconst text = `\nimport nothing from "not-real"\n`\n',
      "ui/utils.ts": 'import type { ClassValue } from "clsx"\nimport { clsx } from "clsx"\n',
      "registry.json": JSON.stringify({
        items: [
          {
            name: "block",
            type: "registry:ui",
            devDependencies: ["cva"],
            files: [{ path: "ui/block.tsx" }, { path: "ui/utils.ts" }],
          },
        ],
      }),
    },
    { registry: { files: ["registry.json"], install: "@acme/{name}" } }
  )
  const text = writeMarkdown((await compiler.markdown(page('<RegistryInstall name="block" />\n'))).value)
  expect(text.match(/^npm install .*$/gm)).toEqual([
    "npm install @base-ui/react clsx",
    // Only the editor needs a package that the files take types from.
    "npm install -D cva @tanstack/table",
  ])
})

const source = `import type { ComponentProps } from "react"

/** Options for {@link send}. */
export type SendOptions = {
  /**
   * How often to retry.
   * @default 3
   */
  retries?: number
  /** Where it goes. */
  to: string | null
  /** @deprecated Use \`to\`. */
  target?: string | null
}

/**
 * Sends a <b>message</b> with {braces}.
 *
 * It waits. See {@link SendOptions}.
 * @param text What to say.
 * @returns Whether it arrived.
 * @example
 * await send("hi")
 */
export async function send(text: string, options?: SendOptions): Promise<boolean> { return !!text && !!options }

export class Queue<T> {
  /** How many wait. */
  size = 0
  private secret = 1
  constructor(readonly limit = 2) { void this.secret }
  /** Adds one. */
  add(item: T): this { void item; return this }
}
export enum Level { Low = 1, High = 2 }
export type Mode = "a" | "b"
export const version = "1"
/** The same letters as send. */
export type Send = { x: 1 }
`

describe("types", () => {
  it("reads a type's properties, and sees a change to them", async () => {
    const { compiler, write } = await project({ "src/index.ts": source })
    expect(compiler.types.table("src/index.ts", "SendOptions").value).toEqual([
      { name: "retries", type: "number", required: false, default: "3", description: "How often to retry." },
      { name: "to", type: "string | null", required: true, description: "Where it goes." },
      { name: "target", type: "string | null", required: false, deprecated: "Use `to`." },
    ])
    await write(
      "src/index.ts",
      source.replace("How often to retry.", "Tries.").replace("retries?: number", "retries?: bigint")
    )
    compiler.types.reset()
    expect(compiler.types.table("src/index.ts", "SendOptions").value[0]).toMatchObject({
      type: "bigint",
      description: "Tries.",
    })
    expect(() => compiler.types.table("src/index.ts", "Gone")).toThrow('no type "Gone" in "src/index.ts"')
  })

  it("describes every kind of export", async () => {
    const { compiler } = await project({ "src/index.ts": source })
    const all = Object.fromEntries(compiler.types.api("src/index.ts").value.map((item) => [item.name, item]))
    expect(Object.entries(all).map(([name, { kind }]) => [name, kind])).toEqual([
      ["Level", "enum"],
      ["Mode", "type"],
      ["Queue", "class"],
      ["send", "function"],
      ["Send", "type"],
      ["SendOptions", "type"],
      ["version", "variable"],
    ])
    expect(all.send).toMatchObject({
      signature: "function send(text: string, options?: SendOptions): Promise<boolean>",
      params: [
        { name: "text", type: "string", required: true, description: "What to say." },
        { name: "options", type: "SendOptions", required: false },
      ],
      returns: { type: "Promise<boolean>", description: "Whether it arrived." },
      examples: ['await send("hi")'],
    })
    expect(all.Queue!.properties.map((row) => row.name).sort()).toEqual(["limit", "size"])
    expect(all.Queue!.methods).toEqual([{ name: "add", signature: "add(item: T): Queue<T>", description: "Adds one." }])
    expect(all.Queue!.signature).toBe("new Queue<T>(limit?: number)")
  })

  it("names a destructured parameter by its comment, or by what it usually is", async () => {
    const { compiler } = await project({
      "src/index.ts": `/**
 * @param to Where.
 * @param settings How to send it.
 */
export function post(to: string, { retries = 3 }: { retries?: number } = {}) { return to + retries }
export function get({ url }: { url: string }) { return url }
export function Card({ title }: { title: string }) { return title }
`,
    })
    const params = Object.fromEntries(
      compiler.types
        .api("src/index.ts")
        .value.map((item) => [item.name, item.params.map((param) => [param.name, param.description])])
    )
    expect(params.post).toEqual([
      ["to", "Where."],
      ["settings", "How to send it."],
    ])
    expect(params.get).toEqual([["options", undefined]])
    expect(params.Card).toEqual([["props", undefined]])
  })

  it("shows no constructor for a class that can't be made with `new`", async () => {
    const { compiler } = await project({
      "src/index.ts": `export abstract class Shape { constructor(readonly sides: number) {} abstract area(): number }
export class Single { private constructor(readonly x: number) {} static make() { return new Single(1) } }
export class Open { constructor(readonly x: number) {} }
`,
    })
    const all = compiler.types.api("src/index.ts").value
    expect(all.map(({ signature, params }) => [signature, params.length])).toEqual([
      ["new Open(x: number)", 1],
      ["abstract class Shape", 0],
      ["class Single", 0],
    ])
  })

  it("keeps the dashes in what a comment says about a parameter", async () => {
    const { compiler } = await project({
      "src/index.ts": `type Wait = (timeout: number, flag: string) => void
/**
 * @param timeout Milliseconds, or -1 to disable.
 * @param flag - Pass -D
 */
export const wait: Wait = () => {}
/** @param flag - Pass -D */
export function run(flag: string) { return flag }
`,
    })
    const all = compiler.types.api("src/index.ts").value
    expect(all.map((item) => item.params.map((param) => param.description))).toEqual([
      ["Pass -D"],
      ["Milliseconds, or -1 to disable.", "Pass -D"],
    ])
  })

  it("reads each package with its own tsconfig.json", async () => {
    const config = (to: string) =>
      JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "#types": [to] } }, include: ["*.ts"] })
    const { compiler, write } = await project({
      "a/tsconfig.json": config("./one.ts"),
      "a/one.ts": "export type Size = 1\n",
      "a/index.ts": 'import type { Size } from "#types"\nexport type A = { size: Size; more: Size | 0 }\n',
      "b/tsconfig.json": config("./two.ts"),
      "b/two.ts": "export type Size = 2\n",
      "b/index.ts": 'import type { Size } from "#types"\nexport type B = { size: Size; more: Size | 0 }\n',
    })
    const more = (file: string, name: string) => compiler.types.table(file, name).value[1]!.type
    const read = () => [more("a/index.ts", "A"), more("b/index.ts", "B"), more("a/index.ts", "A")]
    expect(read()).toEqual(["0 | 1", "0 | 2", "0 | 1"])
    await write("b/two.ts", "export type Size = 3\n")
    compiler.types.reset()
    expect(read()).toEqual(["0 | 1", "0 | 3", "0 | 1"])
  })

  it("gives every export a page of its own that has a description, or none", async () => {
    const { compiler, page } = await project({
      "src/index.ts": `/** [ ](https://a.dev) */
export function index() {}
export function format() {}
export function Format() {}
export function FORMAT() {}
`,
    })
    const pages = apiPages(compiler.types.api("src/index.ts").value, { base: "/api", title: "API" })
    const paths = pages.map((item) => item.path.toLowerCase())
    expect(new Set(paths).size).toBe(5)
    expect(paths.slice(0, 1)).toEqual(["index"])

    for (const { path: name, text } of pages) {
      expect(createPage({ path: name, text, format: "mdx", file: name }).problems, name).toEqual([])
      await compiler.compile(page(text))
    }
  })

  it("writes a page for each export that compiles, with no two files alike on macOS", async () => {
    const { compiler, page } = await project({ "src/index.ts": source })
    const pages = apiPages(compiler.types.api("src/index.ts").value, { base: "/api", title: "API" })
    expect(pages.map((item) => item.path)).toEqual([
      "index",
      "Level",
      "Mode",
      "Queue",
      "send",
      "Send-type",
      "SendOptions",
      "version",
    ])

    for (const { path: name, text } of pages) {
      expect(createPage({ path: name, text, format: "mdx", file: name }).problems, name).toEqual([])
      await compiler.compile(page(text))
    }

    const send = pages.find((item) => item.path === "send")!.text
    expect(send).toContain("[`SendOptions`](/api/SendOptions)")
    expect(send).toContain('description: "Sends a <b>message</b> with {braces}."')
  })
})

describe("server components", () => {
  const messages = (code: string) => checkServerComponent(code, "a.tsx").map(({ line, message }) => [line, message])
  it("names the file, the line and the fix for browser code", () => {
    expect(messages('import { useId, useState as s } from "react"\n')).toEqual([
      [1, '`useState` only works in the browser. Add "use client" as the first line of this file'],
    ])
    expect(messages('import * as React from "react"\nReact.useEffect(() => {})\n')[0]![0]).toBe(2)
    expect(messages("export const A = () => <button onClick={() => {}} />\n")[0]![1]).toMatch(
      /`onClick` needs the browser/
    )
  })
  it("knows both of React's component classes", () => {
    for (const name of ["Component", "PureComponent"])
      expect(messages(`import { ${name} } from "react"\nexport class A extends ${name} {}\n`), name).toHaveLength(1)
  })
  it("accepts what does work on the server", () => {
    expect(
      messages(
        'import { useId, type Component, Suspense } from "react"\nexport const A = () => <Row onRender={() => 1}>useState</Row>\n'
      )
    ).toEqual([])
  })
})
