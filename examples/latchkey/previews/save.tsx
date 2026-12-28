import { Keys, useShortcut } from "@latchkey/react"
import { useState } from "react"

export default function Save() {
  const [saves, setSaves] = useState(0)
  const save = () => setSaves(saves + 1)

  useShortcut("mod+s", save)

  return (
    <div className="flex flex-col items-center gap-3">
      <button type="button" className="flex items-center gap-3 rounded-lg border px-4 py-2" onClick={save}>
        Save <Keys shortcut="mod+s" />
      </button>
      <p role="status">Times saved: {saves}</p>
    </div>
  )
}
