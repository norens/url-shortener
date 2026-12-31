import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import type { CoreDeps } from "../deps.js";
import type { CoreHooks } from "../hooks.js";
import { shortenSchema, updateLinkSchema } from "../lib/validation.js";
import {
  createLink,
  deleteLink,
  getLink,
  listLinks,
  resolveLink,
  updateLink,
} from "../services/link.service.js";

export function linksRoutes(
  depsFor: (env: unknown) => CoreDeps,
  hooks: CoreHooks,
) {
  const links = new Hono<{ Variables: { userId: string } }>();

  links.post("/api/shorten", zValidator("json", shortenSchema), async (c) => {
    const userId = c.get("userId");
    const { long_url, alias, title, expires_at } = c.req.valid("json");

    const result = await createLink(
      depsFor(c.env),
      { userId, long_url, alias, title, expires_at },
      hooks,
    );
    c.executionCtx.waitUntil(result.cachePromise);

    return c.json(
      {
        short_code: result.short_code,
        short_url: result.short_url,
        long_url: result.long_url,
        title: result.title,
        created_at: result.created_at,
      },
      201,
    );
  });

  links.get("/api/resolve/:code", async (c) => {
    const code = c.req.param("code");

    const { cached, cachePromise } = await resolveLink(depsFor(c.env), code);
    if (cachePromise) {
      c.executionCtx.waitUntil(cachePromise);
    }

    return c.json({ short_code: code, long_url: cached.long_url });
  });

  links.get("/api/links", async (c) => {
    const userId = c.get("userId");

    const result = await listLinks(depsFor(c.env), userId, {
      page: parseInt(c.req.query("page") ?? "1", 10),
      perPage: parseInt(c.req.query("per_page") ?? "20", 10),
      search: c.req.query("search") ?? "",
      sort: c.req.query("sort") ?? "created_at",
      ascending: c.req.query("order") === "asc",
    });

    return c.json(result);
  });

  links.get("/api/links/:code", async (c) =>
    c.json(await getLink(depsFor(c.env), c.get("userId"), c.req.param("code"))),
  );

  links.patch(
    "/api/links/:code",
    zValidator("json", updateLinkSchema),
    async (c) => {
      const userId = c.get("userId");
      const code = c.req.param("code");
      const updates = c.req.valid("json");

      const result = await updateLink(
        depsFor(c.env),
        userId,
        code,
        updates,
        hooks,
      );
      c.executionCtx.waitUntil(result.cachePromise);

      return c.json(result.data);
    },
  );

  links.delete("/api/links/:code", async (c) => {
    const userId = c.get("userId");
    const code = c.req.param("code");

    const result = await deleteLink(depsFor(c.env), userId, code);
    c.executionCtx.waitUntil(result.cachePromise);

    return c.json({ success: true });
  });

  return links;
}
