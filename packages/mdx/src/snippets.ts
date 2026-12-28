import { readFile } from "node:fs/promises"
import path from "node:path"

// `// #region name` or `# region name`, in any comment style.
const marker = /^\s*(?:\/\/|\/\*|#|--|<!--)\s*#?(end)?region\b\s*([\w-]*)/

/** Reads `./src/upload.ts` or one region of it, `./src/upload.ts#start`. */
export async function readSnippet(root: string, reference: string) {
  const [name = "", region] = reference.split("#")
  const file = path.resolve(root, name)
  const text = await readFile(file, "utf8").catch(() => {
    throw new Error(`can't read the snippet file "${name}"`)
  })
  const lines = text.split(/\r?\n/)

  let picked = lines

  if (region) {
    const start = lines.findIndex((line) => {
      const match = marker.exec(line)

      return match && !match[1] && match[2] === region
    })

    if (start < 0) throw new Error(`no region "${region}" in "${name}"`)

    let depth = 1
    let end = start + 1

    for (; end < lines.length; end++) {
      const match = marker.exec(lines[end]!)

      if (match && (match[1] ? --depth : ++depth) === 0) break
    }

    if (depth) throw new Error(`region "${region}" in "${name}" never ends`)

    picked = lines.slice(start + 1, end)
  }

  picked = picked.filter((line) => !marker.test(line))

  const indent = Math.min(...picked.filter((line) => line.trim()).map((line) => line.search(/\S/)))

  return {
    file,
    lang: path.extname(name).slice(1) || "text",
    code: picked
      .map((line) => line.slice(Number.isFinite(indent) ? indent : 0))
      .join("\n")
      .replace(/^\n+|\s+$/g, ""),
  }
}
