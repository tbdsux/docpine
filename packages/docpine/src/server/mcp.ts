import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { z } from "zod"

import { remoteDocs, type DocsSource } from "./docs-source.js"

const text = (value: string, isError = false) => ({
  content: [{ type: "text" as const, text: value }],
  ...(isError && { isError }),
})
const readOnly = { readOnlyHint: true, openWorldHint: false }

/** An MCP server that lets a coding agent search and read the docs. */
export function createDocsServer(docs: DocsSource, name = "docs") {
  const server = new McpServer({ name, version: "1.0.0" })

  server.registerTool(
    "search_docs",
    {
      title: "Search the docs",
      description:
        "Finds the sections of the documentation that match some words. Returns each section's page, heading, URL and an excerpt. Read the page with read_page before relying on it.",
      inputSchema: {
        query: z.string().min(1).max(500).describe("A few keywords, such as an API name or a task"),
        project: z.string().optional().describe("Search one project only, on a site that has several"),
        limit: z.number().int().min(1).max(30).default(8),
      },
      annotations: readOnly,
    },
    async ({ query, project, limit }) => {
      const hits = await docs.search(query, { project, limit })

      if (!hits.length) return text(`Nothing matches "${query}". Try fewer or different words, or list_pages.`)

      return text(
        hits.map((hit) => `${hit.title}${hit.heading && ` > ${hit.heading}`}\n${hit.id}\n${hit.excerpt}`).join("\n\n")
      )
    }
  )

  server.registerTool(
    "read_page",
    {
      title: "Read a page",
      description: "Returns one documentation page as Markdown, including its code samples.",
      inputSchema: {
        url: z.string().max(2000).describe('The page\'s URL from search_docs or list_pages, such as "/guides/install"'),
      },
      annotations: readOnly,
    },
    async ({ url }) => {
      const page = await docs.read(url)

      return page === undefined
        ? text(`There is no page at ${url}. Use search_docs or list_pages to find it.`, true)
        : text(page)
    }
  )

  server.registerTool(
    "list_pages",
    {
      title: "List the pages",
      description: "Lists the title and URL of every documentation page.",
      inputSchema: {},
      annotations: readOnly,
    },
    async () => text((await docs.pages()).map((page) => `- [${page.title}](${page.url})`).join("\n"))
  )

  return server
}

/**
 * Answers MCP requests for a deployed site. It takes a `Request` and returns a
 * `Response`, so it runs on Cloudflare Workers, Vercel, Deno, Bun and Node.
 */
export function createMcpHandler({ site, name }: { site: string; name?: string }) {
  const docs = remoteDocs(site)

  return async (request: Request): Promise<Response> => {
    // Nothing is kept between requests, so any instance can answer any of them.
    const server = createDocsServer(docs, name)
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    await server.connect(transport)

    return transport.handleRequest(request)
  }
}
