import { Keys, useShortcut } from "@latchkey/react"
import { useState } from "react"

export const controls = { whenTyping: false }

export default function Typing({ whenTyping }: { whenTyping: boolean }) {
  const [count, setCount] = useState(0)

  useShortcut("x", () => setCount(count + 1), { whenTyping })

  return (
    <div className="flex flex-col items-center gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Type “xylophone” here
        <input className="rounded-md border bg-background px-3 py-2 text-base" />
      </label>
      <p role="status">
        Times <Keys shortcut="x" /> ran: {count}
      </p>
    </div>
  )
}
