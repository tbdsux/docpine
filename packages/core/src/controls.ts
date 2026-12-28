export type ControlValue = string | number | boolean
export type Control =
  | { type: "text" | "number" | "boolean"; default: ControlValue }
  | { type: "choice"; default: ControlValue; options: ControlValue[] }

/** A place in the shown code that follows a control. */
export type Slot = {
  start: number
  end: number
  control: string
  kind: "attribute" | "child" | "value"
  /** For an attribute, its name, which can differ from the control's. */
  attribute?: string
}

/**
 * The code for a control's value. A false attribute still gets its text here, so
 * the highlighter has something to mark; the browser hides it.
 */
export function slotText({ kind, attribute }: Pick<Slot, "kind" | "attribute">, value: ControlValue): string {
  if (kind === "value") return JSON.stringify(value)

  if (kind === "child")
    return typeof value === "string"
      ? /[{}<>]/.test(value) || value !== value.trim() || !value
        ? `{${JSON.stringify(value)}}`
        : value
      : `{${value}}`

  if (typeof value === "boolean") return ` ${attribute}`

  return typeof value === "string" && !value.includes('"')
    ? ` ${attribute}="${value}"`
    : ` ${attribute}={${JSON.stringify(value)}}`
}
