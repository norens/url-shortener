import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeSupabase,
  emptyDb,
  type FakeDb,
  type UrlRow,
} from "./support/fake-supabase";

const state = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => state.client,
}));

import worker from "../index";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const TOKENS = { "valid-token": "u1", "pro-token": "u2", "full-token": "u3" };

let db: FakeDb;

function url(code: string, userId: string, over: Partial<UrlRow> = {}): UrlRow {
  return {
    id: `id-${code}`,
    user_id: userId,
    short_code: code,
    long_url: "https://example.com/a",
    title: null,
    is_active: true,
    expires_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

function seed(row: UrlRow) {
  db.urls.push(row);
  db.click_totals.push({ short_code: row.short_code, total_clicks: 0 });
}

async function call(path: string, init?: RequestInit) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new IncomingRequest(`http://localhost${path}`, init),
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

function authed(
  path: string,
  token: string | null,
  method = "GET",
  body?: unknown,
) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return call(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const shorten = (token: string | null, body: unknown) =>
  authed("/api/shorten", token, "POST", body);

describe("authenticated API characterization", () => {
  beforeEach(async () => {
    for (const prefix of ["url:", "rl:", "clicks_check:"]) {
      const keys = await env.URL_CACHE.list({ prefix });
      for (const key of keys.keys) await env.URL_CACHE.delete(key.name);
    }
    db = emptyDb();
    db.profiles.push(
      { id: "u1", plan: "free", links_limit: 20 },
      { id: "u2", plan: "pro", links_limit: 1000 },
      { id: "u3", plan: "free", links_limit: 2 },
    );
    state.client = createFakeSupabase(db, TOKENS);
  });

  it("POST /api/shorten without Authorization returns 401", async () => {
    const res = await shorten(null, { long_url: "https://example.com" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: "Missing or invalid authorization header",
    });
  });

  it("POST /api/shorten with an unknown token returns 401", async () => {
    const res = await shorten("bad-token", { long_url: "https://example.com" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid or expired token" });
  });

  it("POST /api/shorten returns 201 with exactly the public fields", async () => {
    const res = await shorten("valid-token", {
      long_url: "https://example.com/x",
      title: "T",
    });
    expect(res.status).toBe(201);
    const body = await res.json<Record<string, string>>();
    expect(Object.keys(body).sort()).toEqual([
      "created_at",
      "long_url",
      "short_code",
      "short_url",
      "title",
    ]);
    expect(body.long_url).toBe("https://example.com/x");
    expect(body.title).toBe("T");
    expect(db.urls.at(-1)?.user_id).toBe("u1");
  });

  it("alias becomes the short code and a duplicate returns 409", async () => {
    const first = await shorten("valid-token", {
      long_url: "https://example.com",
      alias: "my-link",
    });
    expect(first.status).toBe(201);
    expect((await first.json<{ short_code: string }>()).short_code).toBe(
      "my-link",
    );
    const second = await shorten("valid-token", {
      long_url: "https://example.com",
      alias: "my-link",
    });
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({
      error: "This alias is already taken",
    });
  });

  it("returns 429 when the user is at links_limit", async () => {
    seed(url("full001", "u3"));
    seed(url("full002", "u3"));
    const res = await shorten("full-token", {
      long_url: "https://example.com",
    });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "Link limit reached. Upgrade your plan for more links.",
    });
  });

  it("rate limits the 21st create within the hour", async () => {
    for (let i = 0; i < 20; i++) {
      expect(
        (await shorten("pro-token", { long_url: "https://example.com" }))
          .status,
      ).toBe(201);
    }
    const res = await shorten("pro-token", { long_url: "https://example.com" });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "Rate limit exceeded. Try again in an hour.",
    });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("POST /api/shorten with an invalid long_url returns 400", async () => {
    const res = await shorten("valid-token", { long_url: "nope" });
    expect(res.status).toBe(400);
  });

  it("GET /api/links returns the paginated shape for the caller only", async () => {
    seed(url("mine001", "u1"));
    seed(url("mine002", "u1"));
    seed(url("other01", "u2"));
    const res = await authed("/api/links", "valid-token");
    expect(res.status).toBe(200);
    const body = await res.json<{
      data: Record<string, unknown>[];
      total: number;
      page: number;
      per_page: number;
      total_pages: number;
    }>();
    expect(Object.keys(body).sort()).toEqual([
      "data",
      "page",
      "per_page",
      "total",
      "total_pages",
    ]);
    expect(body.per_page).toBe(20);
    expect(body.page).toBe(1);
    expect(body.total).toBe(2);
    expect(body.data.map((d) => d.short_code).sort()).toEqual([
      "mine001",
      "mine002",
    ]);
    expect(Object.keys(body.data[0]).sort()).toEqual([
      "created_at",
      "expires_at",
      "id",
      "is_active",
      "long_url",
      "short_code",
      "short_url",
      "title",
      "total_clicks",
      "updated_at",
    ]);
    expect(typeof body.data[0].total_clicks).toBe("number");
  });

  it("PATCH own link returns the update and evicts the cache entry", async () => {
    seed(url("upd1234", "u1"));
    await env.URL_CACHE.put("url:upd1234", "{}");
    const res = await authed("/api/links/upd1234", "valid-token", "PATCH", {
      long_url: "https://example.com/new",
    });
    expect(res.status).toBe(200);
    expect((await res.json<{ long_url: string }>()).long_url).toBe(
      "https://example.com/new",
    );
    expect(await env.URL_CACHE.get("url:upd1234")).toBeNull();
  });

  it("PATCH rejects foreign, unknown and invalid", async () => {
    seed(url("foreign1", "u2"));
    const foreign = await authed(
      "/api/links/foreign1",
      "valid-token",
      "PATCH",
      {
        title: "x",
      },
    );
    expect(foreign.status).toBe(403);
    expect(await foreign.json()).toEqual({ error: "Forbidden" });

    const missing = await authed("/api/links/nope123", "valid-token", "PATCH", {
      title: "x",
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "Link not found" });

    seed(url("own1234", "u1"));
    const invalid = await authed("/api/links/own1234", "valid-token", "PATCH", {
      long_url: "nope",
    });
    expect(invalid.status).toBe(400);
  });

  it("renames a link and keeps its clicks", async () => {
    seed(url("old", "u1"));
    db.click_totals[0].total_clicks = 3;
    db.url_scans.push({ short_code: "old" });
    expect((await call("/old", { redirect: "manual" })).status).toBe(302);
    await env.URL_CACHE.put("url:my-resume", "{}");

    const res = await authed("/api/links/old", "valid-token", "PATCH", {
      alias: "my-resume",
      title: "CV",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      short_code: "my-resume",
      title: "CV",
    });
    expect(await env.URL_CACHE.get("url:old")).toBeNull();
    expect(await env.URL_CACHE.get("url:my-resume")).toBeNull();
    expect(db.url_scans.map((s) => s.short_code)).toEqual([
      "my-resume",
      "my-resume",
    ]);

    const link = await authed("/api/links/my-resume", "valid-token");
    expect(await link.json()).toMatchObject({ total_clicks: 4 });
    expect((await call("/old", { redirect: "manual" })).status).toBe(404);
    expect((await call("/my-resume", { redirect: "manual" })).status).toBe(302);
  });

  it("rejects a taken name and changes nothing", async () => {
    seed(url("first", "u1"));
    seed(url("second", "u2", { long_url: "https://example.com/b" }));
    const res = await authed("/api/links/first", "valid-token", "PATCH", {
      alias: "second",
      title: "changed",
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "This alias is already taken" });
    expect(db.urls.map((u) => [u.short_code, u.title])).toEqual([
      ["first", null],
      ["second", null],
    ]);
    expect((await call("/first", { redirect: "manual" })).status).toBe(302);
    expect((await call("/second", { redirect: "manual" })).status).toBe(302);
  });

  it("accepts the current name unchanged", async () => {
    seed(url("same", "u1"));
    const res = await authed("/api/links/same", "valid-token", "PATCH", {
      alias: "same",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ short_code: "same" });
  });

  it("does not rename another user's link", async () => {
    seed(url("theirs", "u2"));
    const res = await authed("/api/links/theirs", "valid-token", "PATCH", {
      alias: "mine-now",
    });
    expect(res.status).toBe(403);
    expect(db.urls[0].short_code).toBe("theirs");
  });

  it("DELETE own link deactivates it, evicts the cache and redirect returns 410", async () => {
    seed(url("del1234", "u1"));
    await env.URL_CACHE.put("url:del1234", "{}");
    const res = await authed("/api/links/del1234", "valid-token", "DELETE");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(await env.URL_CACHE.get("url:del1234")).toBeNull();
    expect((await call("/del1234")).status).toBe(410);
  });

  it("analytics as free clamps 365d to 30d with 30 daily buckets", async () => {
    const created = new Date(Date.now() - 60 * 86400000).toISOString();
    seed(url("ana1234", "u1", { created_at: created }));
    const res = await authed(
      "/api/analytics/ana1234?period=365d",
      "valid-token",
    );
    expect(res.status).toBe(200);
    const body = await res.json<{
      period: string;
      daily_clicks: unknown[];
      devices: Record<string, number>;
    }>();
    expect(body.period).toBe("30d");
    expect(body.daily_clicks).toHaveLength(30);
    expect(Object.keys(body).sort()).toEqual([
      "clicks_today",
      "daily_clicks",
      "devices",
      "period",
      "period_clicks",
      "recent_scans",
      "short_code",
      "top_cities",
      "top_countries",
      "top_referers",
      "total_clicks",
    ]);
    expect(Object.keys(body.devices).sort()).toEqual([
      "desktop",
      "mobile",
      "tablet",
      "unknown",
    ]);
  });

  it("analytics groups click sources by host, null meaning direct", async () => {
    seed(url("src1234", "u1"));
    const scanned_at = new Date().toISOString();
    for (const referer of [
      "https://www.t.me/some/post",
      "https://user@T.me:8443/x?y=1",
      null,
    ]) {
      db.url_scans.push({ short_code: "src1234", scanned_at, referer });
    }
    const res = await authed("/api/analytics/src1234", "valid-token");
    expect((await res.json<{ top_referers: unknown }>()).top_referers).toEqual([
      { referer: "t.me", clicks: 2 },
      { referer: null, clicks: 1 },
    ]);
  });

  it("analytics period handling for pro and ownership", async () => {
    const created = new Date(Date.now() - 60 * 86400000).toISOString();
    seed(url("pro1234", "u2", { created_at: created }));
    const pro = await authed("/api/analytics/pro1234?period=365d", "pro-token");
    expect((await pro.json<{ period: string }>()).period).toBe("365d");
    const bogus = await authed(
      "/api/analytics/pro1234?period=bogus",
      "pro-token",
    );
    expect((await bogus.json<{ period: string }>()).period).toBe("7d");
    const foreign = await authed("/api/analytics/pro1234", "valid-token");
    expect(foreign.status).toBe(403);
  });

  it("GET /api/me returns plan, count and limit", async () => {
    seed(url("me00001", "u1"));
    seed(url("me00002", "u1"));
    const res = await authed("/api/me", "valid-token");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      plan: "free",
      links_count: 2,
      links_limit: 20,
    });
  });

  it("GET /api/links/:code returns that link, not one that mentions its code", async () => {
    seed(url("abc1234", "u1", { long_url: "https://example.com/right" }));
    seed(
      url("other12", "u1", {
        long_url: "https://example.com/abc1234",
        created_at: "2026-02-01T00:00:00.000Z",
      }),
    );
    const res = await authed("/api/links/abc1234", "valid-token");
    expect(res.status).toBe(200);
    const body = await res.json<Record<string, unknown>>();
    expect(body).toMatchObject({
      short_code: "abc1234",
      long_url: "https://example.com/right",
      total_clicks: 0,
    });
    expect(body).not.toHaveProperty("user_id");
  });

  it("GET /api/links/:code rejects missing links, other users and no token", async () => {
    seed(url("theirs1", "u2"));
    expect((await authed("/api/links/nope", "valid-token")).status).toBe(404);
    expect((await authed("/api/links/theirs1", "valid-token")).status).toBe(
      403,
    );
    expect((await authed("/api/links/theirs1", null)).status).toBe(401);
  });

  it.each([
    "a,b",
    "(draft)",
    "100%",
    "a_b",
    'say "hi"',
    "c:\\dir",
    "a.b",
  ])("search matches %s literally", async (text) => {
    seed(url("match12", "u1", { title: `x ${text} y` }));
    seed(url("other12", "u1", { title: "aXb 100 draft" }));
    const res = await authed(
      `/api/links?search=${encodeURIComponent(text)}`,
      "valid-token",
    );
    expect(res.status).toBe(200);
    const body = await res.json<{ data: { short_code: string }[] }>();
    expect(body.data.map((l) => l.short_code)).toEqual(["match12"]);
  });

  it("an alias that only starts with api redirects", async () => {
    const created = await shorten("valid-token", {
      long_url: "https://example.com/docs",
      alias: "api-doc",
    });
    expect(created.status).toBe(201);
    const res = await call("/api-doc", { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://example.com/docs");
  });

  it.each(["api", "health"])("reserved alias %s is rejected", async (alias) => {
    const res = await shorten("valid-token", {
      long_url: "https://example.com",
      alias,
    });
    expect(res.status).toBe(400);
    expect(db.urls).toHaveLength(0);
  });
});
