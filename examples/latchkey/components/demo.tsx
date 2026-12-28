"use client"

import { Keys, useShortcut } from "@latchkey/react"
import { useEffect, useRef, useState } from "react"

import { Keyboard } from "./keyboard"

const install = "npm install @latchkey/react"
const sets = ["Harbor", "Orchard", "Night shift"]

/** The keyboard on the home page. It follows the reader's own, and three of its shortcuts work. */
export function Demo() {
  const [enabled, setEnabled] = useState(true)
  const [set, setSet] = useState(0)
  const [status, setStatus] = useState("")
  const docs = useRef<HTMLAnchorElement>(null)
  const down = useKeysDown(enabled)

  const copyInstall = async () => {
    const copied = await navigator.clipboard.writeText(install).then(
      () => true,
      () => false
    )
    setStatus(copied ? `Copied: ${install}` : `Your browser didn’t allow copying. The command is: ${install}`)
  }

  const changeKeycaps = () => {
    const next = (set + 1) % sets.length
    setSet(next)
    setStatus(`Keycaps: ${sets[next]}`)
  }

  // #region shortcuts
  useShortcut("c", copyInstall, { enabled })
  useShortcut("t", changeKeycaps, { enabled })
  useShortcut("g d", () => docs.current?.click(), { enabled })
  // #endregion

  const action = "flex w-full cursor-pointer items-center gap-3 py-2 text-left hover:underline underline-offset-4"

  return (
    <div>
      <Keyboard caps={sets[set]!} lit={["KeyC", "KeyT", "KeyG", "KeyD"]} down={down} />
      <ul className="mt-6 grid gap-x-8 sm:grid-cols-3">
        <li className="needs-js">
          <button type="button" className={action} onClick={copyInstall}>
            <Keys shortcut="c" /> Copy the install command
          </button>
        </li>
        <li className="needs-js">
          <button type="button" className={action} onClick={changeKeycaps}>
            <Keys shortcut="t" /> Change the keycaps
          </button>
        </li>
        <li>
          <a ref={docs} href={`${import.meta.env.BASE_URL}guides/install`} className={action}>
            <Keys shortcut="g d" /> Open the docs
          </a>
        </li>
      </ul>
      <div className="needs-js mt-2 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-sm text-muted-foreground">
        <label className="flex cursor-pointer items-center gap-2 py-1">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          Listen to my keyboard
        </label>
        <p role="status" className="min-h-5">
          {status}
        </p>
      </div>
    </div>
  )
}

function useKeysDown(enabled: boolean): ReadonlySet<string> {
  const [down, setDown] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (!enabled) return

    const press = ({ code }: KeyboardEvent) => setDown((old) => new Set(old).add(code))
    const clear = () => setDown(new Set())
    const release = ({ code, key }: KeyboardEvent) => {
      // A Mac doesn't say when other keys come up while Command is held.
      if (key === "Meta") return clear()

      setDown((old) => new Set([...old].filter((item) => item !== code)))
    }

    window.addEventListener("keydown", press)
    window.addEventListener("keyup", release)
    window.addEventListener("blur", clear)

    return () => {
      window.removeEventListener("keydown", press)
      window.removeEventListener("keyup", release)
      window.removeEventListener("blur", clear)
      clear()
    }
  }, [enabled])

  return down
}
