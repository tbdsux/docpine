import Link from "next/link"

import { Star } from "@/ui/star"

export default function StarDemo() {
  return (
    <p>
      <Star /> <Link href="/cli">A framework link</Link>
    </p>
  )
}
