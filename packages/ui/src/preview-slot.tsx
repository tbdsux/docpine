"use client"

import { slotText, type Slot } from "@docpine/core/controls"
import { use, type CSSProperties, type ReactNode } from "react"

import { ControlsContext } from "./preview-context.js"

// The colors for an attribute's name and a text: those of `codeTheme`, or of GitHub's themes, as in the playground.
const color = (part: string, light: string, dark: string) =>
  ({
    "--shiki-light": `var(--code-${part}, ${light})`,
    "--shiki-dark": `var(--code-${part}, ${dark})`,
  }) as CSSProperties
const nameColor = color("literal", "#0550AE", "#79C0FF")
const textColor = color("string", "#0A3069", "#A5D6FF")

/** A part of a preview's code that follows a control. */
export function PreviewSlot({
  control,
  kind,
  attribute,
  children,
}: Pick<Slot, "control" | "kind" | "attribute"> & { children: ReactNode }) {
  const { controls, values } = use(ControlsContext)
  const value = values[control]

  // In JSX, a false attribute is the same as leaving it out.
  if (value === undefined || (kind === "attribute" && value === false)) return null

  if (value === controls[control]?.default) return children

  const text = slotText({ kind, attribute }, value)
  const equals = kind === "attribute" ? text.indexOf("=") : -1

  if (kind === "attribute" && equals < 0) return <span style={nameColor}>{text}</span>

  return (
    <>
      {equals >= 0 && <span style={nameColor}>{text.slice(0, equals)}</span>}
      <span style={kind === "child" ? undefined : textColor}>{text.slice(Math.max(equals, 0))}</span>
    </>
  )
}
