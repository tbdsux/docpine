import { execFile } from "node:child_process"
import { promisify } from "node:util"

const run = promisify(execFile)

/**
 * The date of the last commit that touched each file under a folder, by path
 * relative to that folder. Empty outside git, and in a shallow clone, where
 * every file would get the date of the oldest commit fetched.
 */
export async function lastUpdated(folder: string): Promise<Map<string, string>> {
  const dates = new Map<string, string>()
  const git = (...args: string[]) =>
    run("git", ["-c", "core.quotepath=off", ...args], {
      cwd: folder,
      maxBuffer: 256 * 1024 * 1024,
    }).then(({ stdout }) => stdout)

  try {
    if ((await git("rev-parse", "--is-shallow-repository")).trim() === "true") return dates

    const log = await git("log", "--format=%x00%cI", "--name-only", "--relative", "--", ".")

    for (const commit of log.split("\0").slice(1)) {
      const [date, ...files] = commit.trim().split("\n")

      for (const file of files) if (file && !dates.has(file)) dates.set(file, date!)
    }
  } catch {
    // Not a git repository, no commits yet, or no git installed.
  }

  return dates
}
