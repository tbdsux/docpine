import { Keys, useRecorder, useShortcut } from "@latchkey/react"
import { useState } from "react"

export default function Recorder() {
  const [shortcut, setShortcut] = useState("mod+e")
  const [runs, setRuns] = useState(0)
  const { recording, start } = useRecorder(setShortcut)

  useShortcut(shortcut, () => setRuns(runs + 1))

  return (
    <div className="flex flex-col items-center gap-4">
      <p>
        Archive <Keys shortcut={shortcut} />
      </p>
      <button type="button" className="rounded-lg border px-4 py-2" onClick={start}>
        {recording ? "Press the new keys…" : "Change the shortcut"}
      </button>
      <p role="status">Times archived: {runs}</p>
    </div>
  )
}
