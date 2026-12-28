import { Keys, type Platform } from "@latchkey/react"

export const controls = {
  shortcut: ["mod+k", "mod+shift+p", "ctrl+alt+up", "g d", "?"],
  platform: ["mac", "other"],
}

export default function ShowKeys({ shortcut, platform }: { shortcut: string; platform: Platform }) {
  return <Keys shortcut={shortcut} platform={platform} />
}
