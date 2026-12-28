import { useState } from "react"

export const controls = {
  label: "Clicks",
  step: 1,
}

export default function Counter({ label, step }: { label: string; step: number }) {
  const [count, setCount] = useState(0)

  return (
    <button type="button" className="rounded-lg border px-3 py-1.5" onClick={() => setCount(count + step)}>
      {label}: {count}
    </button>
  )
}
