"use client"

import { useSyncExternalStore } from "react"

import type { Platform } from "./shortcut"

export const currentPlatform = (): Platform => (/Mac|iPhone|iPad/.test(navigator.platform) ? "mac" : "other")

const subscribe = () => () => {}

/**
 * Whether the reader is on a Mac, an iPhone or an iPad.
 *
 * The server can't know, so it answers "other". A Mac gets its own answer once the page has loaded.
 */
export function usePlatform(): Platform {
  return useSyncExternalStore(subscribe, currentPlatform, () => "other")
}
