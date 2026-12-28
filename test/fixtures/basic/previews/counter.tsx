import { useState } from "react"

import Times from "../components/times"
import { Button } from "../components/ui/button"

export default function Counter() {
  const [count, setCount] = useState(0)

  return (
    <Button onClick={() => setCount(count + 1)}>
      <Times count={count} />
    </Button>
  )
}
