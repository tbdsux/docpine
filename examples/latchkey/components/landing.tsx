import { Keys } from "@latchkey/react"
import type { ReactNode } from "react"

import { Demo } from "./demo"

const link = "font-medium underline underline-offset-4"
const base = import.meta.env.BASE_URL

/** The home page. The code it shows, as its children, is what runs the keyboard. */
export function Landing({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl">
      <div className="not-prose">
        <h1 className="text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">Keyboard shortcuts for React</h1>
        <p className="mt-4 mb-8 max-w-2xl text-lg text-muted-foreground">
          <span className="needs-js">This page is listening. Press one of the colored keys on your own keyboard.</span>
          <span className="hide-with-js">A hook that listens, and a component that shows people what to press.</span>
        </p>
        <Demo />
      </div>

      <section className="mt-20 grid items-start gap-x-12 lg:grid-cols-[2fr_3fr]">
        <div className="not-prose">
          <h2 className="text-2xl font-semibold">Three shortcuts, three lines</h2>
          <p className="mt-3 text-muted-foreground">
            This is the code behind the keyboard, taken from this page’s own source. Name the keys, say what they do,
            and the hook takes care of listening and stopping.
          </p>
        </div>
        <div className="min-w-0">{children}</div>
      </section>

      <section className="not-prose mt-16 mb-10 grid gap-x-12 gap-y-10 md:grid-cols-3">
        <div>
          <h2 className="text-xl font-semibold">Quiet while people type</h2>
          <p className="mt-2 text-muted-foreground">
            Shortcuts don’t run in inputs or editable text unless you ask, so a search for “cats” doesn’t set off three
            of them.
          </p>
          <p className="mt-3">
            <a href={`${base}guides/typing`} className={link}>
              Typing and fields
            </a>
          </p>
        </div>
        <div>
          <h2 className="text-xl font-semibold">One name on every computer</h2>
          <p className="mt-2 text-muted-foreground">
            Write <code className="font-mono text-foreground">mod+k</code>. It’s{" "}
            <Keys shortcut="mod+k" platform="mac" /> on a Mac and <Keys shortcut="mod+k" platform="other" /> anywhere
            else, and people see their own.
          </p>
          <p className="mt-3">
            <a href={`${base}guides/show-keys`} className={link}>
              Show the keys
            </a>
          </p>
        </div>
        <div>
          <h2 className="text-xl font-semibold">Theirs to change</h2>
          <p className="mt-2 text-muted-foreground">
            A recorder turns the next press into a shortcut you can save, so people can pick keys that work for them.
          </p>
          <p className="mt-3">
            <a href={`${base}guides/customize`} className={link}>
              Let people pick their keys
            </a>
          </p>
        </div>
      </section>
    </div>
  )
}
