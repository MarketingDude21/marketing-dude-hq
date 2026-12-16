import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
// The default refusal is the single word "Forbidden", which reached a client
// on the Reel editor with nothing to say what refused it. Say what happened
// and record which browser header failed the check (no secrets in these).
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  failureResponse: (ctx) => {
    const h = ctx.request.headers;
    console.warn("[csrf] server function request blocked", {
      secFetchSite: h.get("Sec-Fetch-Site"),
      origin: h.get("Origin"),
      hasReferer: h.get("Referer") !== null,
      host: new URL(ctx.request.url).host,
    });
    return new Response(
      "The app's security check blocked this request before it was processed. Refresh the page and try again. If it keeps happening, turn off any privacy or ad-blocking extension for this site, or try another browser.",
      { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  },
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
