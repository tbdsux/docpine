import { defineMeta } from "@docpine/kit"

export default defineMeta({
  order: [
    "index",
    "markdown",
    "---",
    { title: "Elsewhere" },
    { title: "News", href: "/blog" },
    { title: "Status", href: "https://status.example.com" },
    "code",
    "draft",
  ],
})
