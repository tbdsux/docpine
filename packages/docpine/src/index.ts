import type { Meta } from "@docpine/core"

import type { Config } from "./config.js"

export type { Control, ControlValue, Heading, Meta, NavFolder, NavItem, NavPage, Page, Slot } from "@docpine/core"
export type { SiteInfo } from "@docpine/ui/site"
export type { Config, FileTools, Plugin, PluginInput, PluginResult } from "./config.js"

/** Types the config file. */
export const defineConfig = (config: Config): Config => config

/** Types a `_meta.ts` file. */
export const defineMeta = (meta: Meta): Meta => meta
