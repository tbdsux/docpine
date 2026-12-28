"use client"

import type { ControlValue } from "@docpine/core"
import { use, type ComponentType } from "react"

import { ControlsContext } from "./preview-context.js"

/** Renders a preview with the values picked in its controls. */
export function PreviewDemo({ component: Component }: { component: ComponentType<Record<string, ControlValue>> }) {
  return <Component {...use(ControlsContext).values} />
}
