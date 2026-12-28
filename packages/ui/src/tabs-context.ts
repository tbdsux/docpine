"use client"

import { createContext } from "react"

/** Tells each TabPanel which tab is open. */
export const TabsContext = createContext({ active: 0, id: "" })
