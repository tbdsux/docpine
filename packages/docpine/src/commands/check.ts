import { loadConfig } from "../config.js"
import { count, log, printProblems } from "../log.js"
import { checkSite, loadSite } from "../site.js"

export async function check(root: string) {
  const site = await loadSite(await loadConfig(root))
  const problems = await checkSite(site)
  printProblems(problems)

  if (problems.length) throw new Error(`${count(problems.length, "problem")} to fix.`)

  log.done(`No problems in ${count(site.pages.length, "page")}.`)
}
