import { Hono } from "hono";
import type { CoreDeps } from "../deps.js";
import type { CoreHooks } from "../hooks.js";
import { getAnalytics } from "../services/analytics.service.js";

export function analyticsRoutes(
  depsFor: (env: unknown) => CoreDeps,
  hooks: CoreHooks,
) {
  const analytics = new Hono<{ Variables: { userId: string } }>();

  analytics.get("/api/analytics/:code", async (c) => {
    const userId = c.get("userId");
    const code = c.req.param("code");
    const period = c.req.query("period");

    const result = await getAnalytics(
      depsFor(c.env),
      userId,
      code,
      period,
      hooks,
    );
    return c.json(result);
  });

  return analytics;
}
