import type { Problem } from "@docpine/core"

/** Errors in the author's files, each with the place to fix. */
export class DocpineError extends Error {
  override name = "DocpineError"
  constructor(public problems: Problem[]) {
    super(problems.map(formatProblem).join("\n"))
  }
}

export function formatProblem({ file, line, column, message }: Problem) {
  const at = [file, line, line && column].filter(Boolean).join(":")

  return `${at} - ${message}`
}
