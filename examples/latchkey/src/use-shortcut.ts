"use client"

import { useEffect, useEffectEvent, useMemo } from "react"

import { isModifier, matchesPress, parseShortcut } from "./shortcut"
import { currentPlatform } from "./use-platform"

export type ShortcutOptions = {
  /**
   * Whether the shortcut listens at all.
   * @default true
   */
  enabled?: boolean
  /**
   * Also run while the reader types in a field.
   * @default false
   */
  whenTyping?: boolean
  /**
   * How many milliseconds a sequence waits for its next key.
   * @default 1000
   */
  timeout?: number
}

/**
 * Runs a function when someone presses a shortcut anywhere on the page.
 *
 * It stops listening when the component goes away. The browser's own action for the
 * keys is prevented, and a key that something else already handled is left alone.
 *
 * @param shortcut What to press, such as "mod+k", "?" or "g d".
 * @param onPress Called with the event of the last key. It can change between renders.
 * @param options When it listens.
 * @example
 * useShortcut("mod+s", () => save())
 */
export function useShortcut(
  shortcut: string,
  onPress: (event: KeyboardEvent) => void,
  { enabled = true, whenTyping = false, timeout = 1000 }: ShortcutOptions = {}
): void {
  const run = useEffectEvent(onPress)
  const presses = useMemo(() => parseShortcut(shortcut), [shortcut])

  useEffect(() => {
    if (!enabled) return

    const platform = currentPlatform()
    let at = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || isModifier(event.key)) return

      if (!whenTyping && isTyping(event)) return

      clearTimeout(timer)

      // The key that breaks a sequence can be the one that starts it again.
      if (!matchesPress(event, presses[at]!, platform)) at = 0

      if (!matchesPress(event, presses[at]!, platform)) return

      at += 1

      if (at < presses.length) {
        timer = setTimeout(() => (at = 0), timeout)

        return
      }

      at = 0
      event.preventDefault()
      run(event)
    }

    window.addEventListener("keydown", onKeyDown)

    return () => {
      clearTimeout(timer)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [presses, enabled, whenTyping, timeout])
}

const notText = ["button", "checkbox", "color", "file", "radio", "range", "reset", "submit"]
const textField = `textarea, select, input:not(${notText.map((type) => `[type=${type}]`).join(", ")})`

function isTyping(event: KeyboardEvent) {
  // The first in the path is the real target, also inside a web component.
  const [target] = event.composedPath()

  return target instanceof HTMLElement && (target.isContentEditable || target.matches(textField))
}
