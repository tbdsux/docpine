import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { builtins, fileName, uiFile } from "../components.js"
import { loadConfig } from "../config.js"
import { log } from "../log.js"

/** Copies a component's source into the project and points the config at it. */
export async function eject(root: string, name: string | undefined) {
  const names = [...builtins.keys()]
  const component = names.find((item) => item.toLowerCase() === name?.toLowerCase().replaceAll("-", ""))

  if (!component)
    throw new Error(
      `${name ? `There is no component "${name}".` : "Say which component to copy."} These can be ejected:\n  ${names.join("\n  ")}`
    )

  const config = await loadConfig(root)

  if (config.components[component])
    throw new Error(`${component} is already replaced by ${path.relative(root, config.components[component])}.`)

  const target = path.join("components", `${fileName(component)}.tsx`)

  if (existsSync(path.join(root, target)))
    throw new Error(`${target} already exists. Move it, or add it to \`components\` in ${path.basename(config.file)}.`)

  const source = path.join(path.dirname(uiFile("@docpine/ui/styles.css")), `${fileName(component)}.tsx`)
  const code = ejected(await readFile(source, "utf8"))
  await mkdir(path.join(root, "components"), { recursive: true })
  await writeFile(path.join(root, target), code)
  log.done(`Copied ${component} to ${target}. It's yours now, so Docpine updates won't change it.`)

  const packages = ["@docpine/ui", "@docpine/core"].filter((item) => code.includes(`"${item}/`))

  if (packages.length)
    log.info(`It uses parts of ${packages.join(" and ")}. Install that too if your editor can't find its types.`)

  const line = `${component}: "./${target.split(path.sep).join("/")}"`
  const text = await readFile(config.file, "utf8")
  const changed = addComponent(text, line)

  if (changed) {
    await writeFile(config.file, changed)
    // The edit is by text, so make sure it says what it should.
    const works = await loadConfig(root).then(
      (next) => next.components[component] === path.join(root, target),
      () => false
    )

    if (works) return log.info(`Added it to \`components\` in ${path.basename(config.file)}.`)

    await writeFile(config.file, text)
  }

  log.info(`Add this to ${path.basename(config.file)}:\n\n  components: { ${line} },`)
}

/** The component's source, with its neighbors imported from the package and its types from `@docpine/kit`. */
export const ejected = (code: string) =>
  code
    .replace(/(from |import\()"\.\/([\w-]+)\.js"/g, '$1"@docpine/ui/$2"')
    .replace(/(import type [^"]* from )"@docpine\/core"/g, '$1"@docpine/kit"')

/** Adds a line to the config's `components`, or returns undefined when the file is written in a way this can't follow. */
export function addComponent(text: string, line: string) {
  const existing = /^([ \t]*)components:\s*\{/m.exec(text)

  if (existing) {
    const at = existing.index + existing[0].length
    const rest = text.slice(at)
    const inline = /^[^\n]*\}/.test(rest)

    return `${text.slice(0, at)}${inline ? ` ${line},` : `\n${existing[1]}  ${line},`}${rest}`
  }

  const end = /,?[ \t]*\n?\}\)\s*;?\s*$/.exec(text)

  return end ? `${text.slice(0, end.index)},\n  components: { ${line} },\n})\n` : undefined
}
