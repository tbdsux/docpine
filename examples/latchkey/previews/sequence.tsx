import { Keys, useShortcut } from "@latchkey/react"
import { useState } from "react"

export default function Sequence() {
  const [folder, setFolder] = useState("Inbox")

  useShortcut("g i", () => setFolder("Inbox"))
  useShortcut("g s", () => setFolder("Sent"))

  return (
    <div className="flex flex-col items-center gap-4">
      <p role="status" className="text-2xl font-semibold">
        {folder}
      </p>
      <p>
        <Keys shortcut="g i" /> for the inbox, <Keys shortcut="g s" /> for sent mail
      </p>
    </div>
  )
}
