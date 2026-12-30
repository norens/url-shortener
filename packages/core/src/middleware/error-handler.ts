import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { AppError, RateLimitError } from "../errors/index.js";

export function errorHandler(err: Error, c: Context) {
  if (err instanceof RateLimitError) {
    const res = c.json(
      { error: err.message },
      err.statusCode as ContentfulStatusCode,
    );
    if (err.retryAfter) {
      res.headers.set("Retry-After", String(err.retryAfter));
    }
    return res;
  }

  if (err instanceof AppError) {
    return c.json(
      { error: err.message },
      err.statusCode as ContentfulStatusCode,
    );
  }

  // Unknown errors — don't leak internals
  console.error("Unhandled error:", err);
  return c.json({ error: "Internal server error" }, 500);
}
