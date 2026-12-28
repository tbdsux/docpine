"use client"

import { Fragment } from "react"

import { describeShortcut, formatShortcut, type Platform } from "./shortcut"
import { usePlatform } from "./use-platform"

export type KeysProps = {
  /** The shortcut to show, such as "mod+k". */
  shortcut: string
  /** Shows the keys of this platform. Without it, the reader's own. */
  platform?: Platform
  /**
   * For your own styles. Each key inside is a `<kbd>`.
   * @default "latchkey-keys"
   */
  className?: string
}

/**
 * Shows a shortcut as keys, with the names the reader's keyboard has.
 *
 * Screen readers get the words, such as "Command K". The component has no styles of its own.
 *
 * @param props What to show, and for whom.
 * @example
 * <Keys shortcut="mod+k" />
 */
export function Keys({ shortcut, platform, className = "latchkey-keys" }: KeysProps) {
  const detected = usePlatform()
  const shown = platform ?? detected

  return (
    <span role="img" aria-label={describeShortcut(shortcut, shown)} className={className}>
      {formatShortcut(shortcut, shown).map((labels, index) => (
        <Fragment key={index}>
          {index > 0 && " then "}
          {labels.map((label) => (
            <kbd key={label}>{label}</kbd>
          ))}
        </Fragment>
      ))}
    </span>
  )
}
