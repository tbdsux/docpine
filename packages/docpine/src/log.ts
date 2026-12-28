import { styleText } from "node:util"

import type { Problem } from "@docpine/core"
import { formatProblem } from "@docpine/mdx"

export const log = {
  info: (message: string) => console.log(message),
  done: (message: string) => console.log(styleText("green", message)),
  warn: (message: string) => console.warn(styleText("yellow", message)),
  error: (message: string) => console.error(styleText("red", message)),
}

export function printProblems(problems: Problem[], print = log.error) {
  for (const problem of [...problems].sort((a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0)))
    print(formatProblem(problem))
}

export const count = (number: number, word: string) => `${number} ${word}${number === 1 ? "" : "s"}`
