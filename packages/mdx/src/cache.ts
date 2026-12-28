import { createHash } from "node:crypto"
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"

export const hash = (...parts: unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32)

/** The hash of a file's bytes, since an image isn't text. Empty when the file isn't there. */
const hashFile = (file: string) =>
  readFile(file).then(
    (data) => createHash("sha256").update(data).digest("hex").slice(0, 32),
    () => ""
  )

type Entry<T> = { deps: [file: string, hash: string][]; value: T }

/**
 * Keeps results on disk. An entry is used again only while every file it was
 * made from still has the same content.
 */
export function createCache(dir: string | undefined) {
  type Result<T> = { value: T; deps: string[] }
  type Run<T> = () => Promise<{ value: T; deps: Iterable<string> }>
  // Asking for the same thing while it's being made waits for that one.
  const running = new Map<string, Promise<Result<unknown>>>()
  const used = new Set<string>()

  const cached = <T>(key: string, run: Run<T>): Promise<Result<T>> => {
    used.add(key)
    let result = running.get(key) as Promise<Result<T>> | undefined

    if (!result) {
      result = make(key, run).finally(() => running.delete(key))
      running.set(key, result)
    }

    return result
  }

  /** Removes what this run didn't use, after a run that used everything there is. */
  const prune = async () => {
    for (const name of dir ? await readdir(dir).catch(() => []) : [])
      if (name.endsWith(".json") && !used.has(name.slice(0, -5))) await rm(path.join(dir!, name), { force: true })
  }

  return { cached, prune }

  async function make<T>(key: string, run: Run<T>): Promise<Result<T>> {
    const file = dir && path.join(dir, `${key}.json`)

    if (file) {
      try {
        const entry = JSON.parse(await readFile(file, "utf8")) as Entry<T>
        const fresh = await Promise.all(entry.deps.map(async ([dep, old]) => (await hashFile(dep)) === old))

        if (fresh.every(Boolean)) return { value: entry.value, deps: entry.deps.map(([dep]) => dep) }
      } catch {
        // Not cached yet, or a file that was cut off. Make it again.
      }
    }

    const { value, deps } = await run()
    const list = [...new Set(deps)]

    if (file) {
      const entry: Entry<T> = {
        deps: await Promise.all(list.map(async (dep) => [dep, await hashFile(dep)] as [string, string])),
        value,
      }
      await mkdir(dir, { recursive: true })
      // Renaming is atomic, so a build running next to this one never reads half a file.
      const temporary = `${file}.${process.pid}`
      await writeFile(temporary, JSON.stringify(entry))
      await rename(temporary, file)
    }

    return { value, deps: list }
  }
}
