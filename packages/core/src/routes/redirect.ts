import { Hono } from "hono";
import type { CoreDeps } from "../deps.js";
import type { CoreHooks } from "../hooks.js";
import { isBot } from "../lib/bot.js";
import { trackClickIfAllowed } from "../services/click.service.js";
import { resolveLink } from "../services/link.service.js";
import { ALIAS_REGEX, RESERVED_CODES } from "../types/index.js";

function addQuery(url: URL, requestUrl: string) {
  const extra = new URLSearchParams(
    [...new URL(requestUrl).searchParams].filter(
      ([name]) => !url.searchParams.has(name),
    ),
  ).toString();
  if (extra) {
    url.search = [url.search.slice(1), extra].filter(Boolean).join("&");
  }
}

export function redirectRoutes(
  depsFor: (env: unknown) => CoreDeps,
  hooks: CoreHooks,
  previewUrl?: (env: unknown, code: string) => string,
  forwardQuery = false,
) {
  const redirect = new Hono();

  redirect.get("/:code", async (c) => {
    const code = c.req.param("code");

    if (RESERVED_CODES.includes(code)) {
      return c.notFound();
    }

    if (code.endsWith("+")) {
      const target = code.slice(0, -1);
      if (
        !previewUrl ||
        !ALIAS_REGEX.test(target) ||
        RESERVED_CODES.includes(target)
      ) {
        return c.notFound();
      }
      return c.redirect(previewUrl(c.env, target), 302);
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

    const target = new URL(cached.long_url);
    if (forwardQuery) addQuery(target, c.req.url);
    return c.redirect(target.href, 302);
  });

  return redirect;
}
