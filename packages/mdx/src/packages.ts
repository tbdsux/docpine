const managers = ["npm", "pnpm", "yarn", "bun"] as const
type Manager = (typeof managers)[number]

const words: Record<string, Record<Manager, string>> = {
  "npm install": { npm: "npm install", pnpm: "pnpm add", yarn: "yarn add", bun: "bun add" },
  "npm create": { npm: "npm create", pnpm: "pnpm create", yarn: "yarn create", bun: "bun create" },
  // With `run`, because a script such as `check` can share its name with a command.
  "npm run": { npm: "npm run", pnpm: "pnpm run", yarn: "yarn run", bun: "bun run" },
  npx: { npm: "npx", pnpm: "pnpm dlx", yarn: "yarn dlx", bun: "bunx --bun" },
}

/** Rewrites an npm command for each package manager. */
export function packageCommands(command: string) {
  return managers.map((manager) => ({
    label: manager,
    code: command
      .trim()
      .split("\n")
      .map((line) => {
        const normal = line.trim().replace(/^npm (?:i|add)\b/, "npm install")

        if (normal === "npm install") return `${manager} install`

        const start = Object.keys(words).find((key) => normal.startsWith(`${key} `))

        if (!start) return line

        let rest = normal.slice(start.length)

        // Only npm create takes a version tag that the others spell the same way,
        // and only npm needs `--` before the flags it passes on.
        if (manager !== "npm") rest = rest.replace(/ -- /, " ")

        if (start === "npm install" && manager !== "npm") rest = rest.replace(/ --save-dev\b/, " -D")

        return words[start]![manager] + rest
      })
      .join("\n"),
  }))
}
