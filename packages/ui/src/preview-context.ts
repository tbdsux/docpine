"use client"

import type { Control, ControlValue } from "@docpine/core"
import { createContext } from "react"

export const ControlsContext = createContext<{
  controls: Record<string, Control>
  values: Record<string, ControlValue>
}>({ controls: {}, values: {} })
