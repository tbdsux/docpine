import { useState } from "react"

export default function Counter() {
  const [count, setCount] = useState(0)

  return (
    <button type="button" className="rounded-lg border px-3 py-1.5" onClick={() => setCount(count + 1)}>
      Clicked {count} times
    </button>
  )
}
