"use client"

import { javascript } from "@codemirror/lang-javascript"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { tags } from "@lezer/highlight"
import { basicSetup, EditorView } from "codemirror"
import { Component, createElement, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react"
import { transform } from "sucrase"

import type { PlaygroundProps } from "./playground.js"

type Result = { component: ComponentType } | { error: string }

/** The colors of the themes that code blocks use, so opening the editor doesn't change them. `codeTheme` sets the variables. */
const colors = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.operator, tags.function(tags.punctuation)],
    color: "var(--code-keyword, light-dark(#cf222e, #ff7b72))",
  },
  { tag: [tags.string, tags.regexp], color: "var(--code-string, light-dark(#0a3069, #a5d6ff))" },
  {
    tag: [tags.literal, tags.atom, tags.self, tags.attributeName, tags.definition(tags.variableName)],
    color: "var(--code-literal, light-dark(#0550ae, #79c0ff))",
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.function(tags.definition(tags.variableName)),
    ],
    color: "var(--code-function, light-dark(#6639ba, #d2a8ff))",
  },
  { tag: [tags.typeName, tags.className], color: "var(--code-type, light-dark(#953800, #ffa657))" },
  { tag: tags.tagName, color: "var(--code-tag, light-dark(#0550ae, #7ee787))" },
  { tag: tags.comment, color: "var(--code-comment, light-dark(#59636e, #9198a1))" },
])

/** Edits a component and shows it running. The code runs only in the reader's own browser. */
export default function PlaygroundEditor({ code, modules }: Omit<PlaygroundProps, "children">) {
  const host = useRef<HTMLDivElement>(null)
  const [source, setSource] = useState(code)
  const [loaded, setLoaded] = useState<Record<string, unknown>>()
  const [result, setResult] = useState<Result>()

  useEffect(() => {
    setSource(code)
    const view = new EditorView({
      doc: code,
      parent: host.current!,
      extensions: [
        basicSetup,
        syntaxHighlighting(colors),
        javascript({ jsx: true, typescript: true }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": "Code editor" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) setSource(update.state.doc.toString())
        }),
      ],
    })

    return () => view.destroy()
  }, [code])

  useEffect(() => {
    let current = true
    Promise.all(
      Object.entries(modules).map(
        // The compiled code looks for a default export only in a module that has this mark.
        async ([name, get]) => [name, { __esModule: true, ...((await get()) as object) }] as const
      )
    ).then(
      (entries) => current && setLoaded(Object.fromEntries(entries)),
      (error: unknown) => current && setResult({ error: String(error) })
    )

    return () => {
      current = false
    }
  }, [modules])

  useEffect(() => {
    if (!loaded) return

    const timer = setTimeout(() => setResult(run(source, loaded)), 200)

    return () => clearTimeout(timer)
  }, [source, loaded])

  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="not-prose flex min-h-40 items-center justify-center p-8">
        {!result ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : "error" in result ? (
          <Problem message={result.error} />
        ) : (
          <Boundary key={source}>{createElement(result.component)}</Boundary>
        )}
      </div>
      <div ref={host} className="playground-code border-t text-sm" />
    </div>
  )
}

function run(source: string, modules: Record<string, unknown>): Result {
  try {
    const { code } = transform(source, {
      transforms: ["typescript", "jsx", "imports"],
      jsxRuntime: "automatic",
      production: true,
    })
    const module = { exports: {} as { default?: ComponentType } }
    const require = (name: string) => {
      if (Object.hasOwn(modules, name)) return modules[name]

      throw new Error(
        `This playground can’t import "${name}". It has ${Object.keys(modules)
          .filter((key) => key !== "react/jsx-runtime")
          .join(", ")}.`
      )
    }

    new Function("require", "module", "exports", code)(require, module, module.exports)
    const component = module.exports.default

    return typeof component === "function" ? { component } : { error: "Export a component as the default export." }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

function Problem({ message }: { message: string }) {
  return (
    <p role="alert" className="font-mono text-sm whitespace-pre-wrap text-destructive">
      {message}
    </p>
  )
}

class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override render() {
    return this.state.error ? <Problem message={this.state.error.message} /> : this.props.children
  }
}
