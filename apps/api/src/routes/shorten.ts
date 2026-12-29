import { zValidator } from "@hono/zod-validator";
import { RateLimitError } from "@nazarf/qurl-core";
import {
  ANONYMOUS_LINK_EXPIRY_DAYS,
  ANONYMOUS_RATE_LIMIT,
  ANONYMOUS_RATE_LIMIT_WINDOW,
} from "@qurl/shared";
import { Hono } from "hono";
import { core } from "../core";
import { anonymousShortenSchema } from "../lib/validation";
import { checkRateLimit } from "../repositories/cache.repository";
import { CF_HEADERS, type Env } from "../types";

const anonymousShorten = new Hono<{ Bindings: Env }>();

anonymousShorten.post(
  "/api/shorten/anonymous",
  zValidator("json", anonymousShortenSchema),
  async (c) => {
    const { url } = c.req.valid("json");

    const deps = core.depsFor(c.env);

    const ip =
      c.req.header(CF_HEADERS.CONNECTING_IP) ||
      c.req.header("x-forwarded-for") ||
      "unknown";

    const rl = await checkRateLimit(
      deps.kv,
      `anon:${ip}`,
      ANONYMOUS_RATE_LIMIT,
      ANONYMOUS_RATE_LIMIT_WINDOW,
    );
    if (!rl.allowed) {
      throw new RateLimitError(
        "Rate limit exceeded. Try again in an hour.",
        rl.retryAfter,
      );
    }

    const expiresAt = new Date(
      Date.now() + ANONYMOUS_LINK_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

    const result = await core.services.createLink(deps, {
      userId: null,
      long_url: url,
      expires_at: expiresAt,
    });
    c.executionCtx.waitUntil(result.cachePromise);

    return c.json(
      {
        short_code: result.short_code,
        short_url: result.short_url,
        long_url: result.long_url,
        expires_at: expiresAt,
      },
      201,
    );
  },
);

export { anonymousShorten };
