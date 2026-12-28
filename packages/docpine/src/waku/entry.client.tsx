import { StrictMode } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import { unstable_defaultRootOptions as options } from "waku/client"
import { Router } from "waku/router/client"

const app = (
  <StrictMode>
    <Router />
  </StrictMode>
)

if ((globalThis as { __WAKU_HYDRATE__?: boolean }).__WAKU_HYDRATE__) hydrateRoot(document, app, options)
else createRoot(document, options).render(app)
