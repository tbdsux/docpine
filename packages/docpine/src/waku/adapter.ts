import { unstable_createServerEntryAdapter as createServerEntryAdapter } from "waku/adapter-builders"

/** Answers requests in dev and renders files in a build. There is no server to deploy. */
export default createServerEntryAdapter(({ processRequest, processBuild }) => ({
  fetch: async (request: Request) => (await processRequest(request)) ?? new Response("Not found", { status: 404 }),
  build: processBuild,
}))
