import type { Plugin } from "@docpine/kit"

export type RobotsOptions = {
  /** Paths that crawlers should stay out of, such as "/drafts". */
  disallow?: string[]
  /** Whether crawlers that collect text for training AI models may read the site. Defaults to true. */
  aiTraining?: boolean
}

// Named by their owners as the ones to block. Search and AI assistants use others.
const training = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "meta-externalagent", "CCBot"]

/** Writes `robots.txt`, with the sitemap and what crawlers may read. */
export function robots({ disallow = [], aiTraining = true }: RobotsOptions = {}): Plugin {
  return {
    name: "robots",
    setup({ site }) {
      if (site.base)
        throw new Error(
          `crawlers only read robots.txt at the top of a domain, and this site is at ${site.base}. Remove the plugin, and put the rules in ${site.origin}/robots.txt`
        )

      const wrong = disallow.find((path) => !path.startsWith("/"))

      if (wrong !== undefined) throw new Error(`\`disallow\` has "${wrong}", which must start with "/"`)

      const groups = [
        ["User-agent: *", ...(disallow.length ? disallow.map((path) => `Disallow: ${path}`) : ["Allow: /"])],
        ...(aiTraining ? [] : [[...training.map((name) => `User-agent: ${name}`), "Disallow: /"]]),
        ...(site.origin ? [[`Sitemap: ${site.origin}/sitemap.xml`]] : []),
      ]

      return { files: { "/robots.txt": () => `${groups.map((lines) => lines.join("\n")).join("\n\n")}\n` } }
    },
  }
}
