"use client"

import { useEffect, useEffectEvent, useState } from "react"

import { toShortcut } from "./shortcut"
import { currentPlatform } from "./use-platform"

export type Recorder = {
  /** Whether the next press will be recorded. */
  recording: boolean
  /** Waits for the next press. */
  start: () => void
  /** Stops waiting. */
  stop: () => void
}

/**
 * Turns the next key press into a shortcut, so people can pick their own.
 *
 * While it records, other shortcuts on the page don't run. Escape and Tab stop it
 * without recording, so nobody gets stuck.
 *
 * @param onRecord Called with the shortcut, such as "mod+shift+k".
 * @example
 * const { recording, start } = useRecorder((shortcut) => save(shortcut))
 */
export function useRecorder(onRecord: (shortcut: string) => void): Recorder {
  const [recording, setRecording] = useState(false)
  const record = useEffectEvent(onRecord)

  useEffect(() => {
    if (!recording) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") return setRecording(false)

      event.preventDefault()
      event.stopPropagation()

      if (event.key === "Escape") return setRecording(false)

      const shortcut = toShortcut(event, currentPlatform())

      if (!shortcut) return

      setRecording(false)
      record(shortcut)
    }

    // Before anything else on the page gets the key.
    window.addEventListener("keydown", onKeyDown, { capture: true })

    return () => window.removeEventListener("keydown", onKeyDown, { capture: true })
  }, [recording])

  return { recording, start: () => setRecording(true), stop: () => setRecording(false) }
}
