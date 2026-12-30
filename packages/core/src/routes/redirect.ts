import { Hono } from "hono";
import type { CoreDeps } from "../deps.js";
import type { CoreHooks } from "../hooks.js";
import { isBot } from "../lib/bot.js";
import { trackClickIfAllowed } from "../services/click.service.js";
import { resolveLink } from "../services/link.service.js";
import { RESERVED_CODES } from "../types/index.js";

export function redirectRoutes(
  depsFor: (env: unknown) => CoreDeps,
  hooks: CoreHooks,
) {
  const redirect = new Hono();

  redirect.get("/:code", async (c) => {
    const code = c.req.param("code");

    if (RESERVED_CODES.includes(code)) {
      return c.notFound();
    }

    const deps = depsFor(c.env);

    const { cached, cachePromise } = await resolveLink(deps, code);
    if (cachePromise) {
      c.executionCtx.waitUntil(cachePromise);
    }

    const userAgent = c.req.header("user-agent") ?? null;
    const isAutomated =
      c.req.method === "HEAD" ||
      c.req.header("sec-purpose")?.toLowerCase().includes("prefetch") ||
      isBot(userAgent);

    if (!isAutomated) {
      const meta = {
        country: c.req.header("cf-ipcountry") ?? null,
        city: c.req.header("cf-ipcity") ?? null,
        userAgent,
        referer: c.req.header("referer") ?? null,
      };

      c.executionCtx.waitUntil(
        trackClickIfAllowed(deps, code, cached.user_id, meta, hooks),
      );
    }

    return c.redirect(cached.long_url, 302);
  });

  return redirect;
}
