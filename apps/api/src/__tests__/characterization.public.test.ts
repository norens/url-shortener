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
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

let db: FakeDb;

function url(code: string, over: Partial<UrlRow> = {}): UrlRow {
  return {
    id: `id-${code}`,
    user_id: null,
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

function anonymous(url: string, ip = "1.1.1.1") {
  return call("/api/shorten/anonymous", {
    method: "POST",
    headers: { "Content-Type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify({ url }),
  });
}

describe("public API characterization", () => {
  beforeEach(async () => {
    for (const prefix of ["url:", "rl:", "clicks_check:"]) {
      const keys = await env.URL_CACHE.list({ prefix });
      for (const key of keys.keys) await env.URL_CACHE.delete(key.name);
    }
    db = emptyDb();
    state.client = createFakeSupabase(db, {});
  });

  it("GET /health returns ok with nosniff", async () => {
    const res = await call("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it.each([
    ["/", "https://qurl.nazarf.dev"],
    ["/cv+", "https://qurl.nazarf.dev/p/cv"],
  ])("GET %s redirects to the site", async (path, location) => {
    const res = await call(path);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe(location);
  });

  it("OPTIONS /api/links allows the qurl origin", async () => {
    const res = await call("/api/links", {
      method: "OPTIONS",
      headers: {
        Origin: "https://qurl.nazarf.dev",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://qurl.nazarf.dev",
    );
  });

  it("redirects a DB-only active link, caches it and records the click", async () => {
    seed(url("abc1234"));
    const res = await call("/abc1234", {
      headers: { "cf-ipcountry": "UA", "user-agent": IPHONE_UA },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://example.com/a");
    expect(
      Object.keys(JSON.parse((await env.URL_CACHE.get("url:abc1234"))!)),
    ).toEqual(["long_url", "expires_at", "is_active", "user_id"]);
    expect(db.url_scans).toHaveLength(1);
    expect(db.url_scans[0]).toMatchObject({
      short_code: "abc1234",
      country: "UA",
      device_type: "mobile",
    });
    expect(
      db.click_totals.find((t) => t.short_code === "abc1234")?.total_clicks,
    ).toBe(1);
  });

  it.each<[string, RequestInit]>([
    ["a bot", { headers: { "user-agent": "TelegramBot (like TwitterBot)" } }],
    [
      "a HEAD request",
      { method: "HEAD", headers: { "user-agent": IPHONE_UA } },
    ],
    [
      "a prefetch",
      { headers: { "user-agent": IPHONE_UA, "sec-purpose": "prefetch" } },
    ],
    [
      "a prerender prefetch in any case",
      { headers: { "sec-purpose": "Prefetch;prerender" } },
    ],
  ])("redirects %s without counting it", async (_, init) => {
    db.profiles.push({ id: "owner", plan: "free", links_limit: 10 });
    seed(url("bot1234", { user_id: "owner" }));

    const res = await call("/bot1234", init);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://example.com/a");
    expect(db.url_scans).toHaveLength(0);
    expect(db.click_totals[0].total_clicks).toBe(0);
    expect(await env.URL_CACHE.get("clicks_check:user:owner")).toBeNull();

    await call("/bot1234", { headers: { "user-agent": IPHONE_UA } });
    expect(db.url_scans).toHaveLength(1);
    expect(db.click_totals[0].total_clicks).toBe(1);
  });

  it("unknown code returns 404", async () => {
    const res = await call("/nope123");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("deactivated link returns 410", async () => {
    seed(url("off1234", { is_active: false }));
    const res = await call("/off1234");
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: "Link has been deactivated" });
  });

  it("expired link returns 410", async () => {
    seed(url("old1234", { expires_at: "2020-01-01T00:00:00.000Z" }));
    const res = await call("/old1234");
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: "Link has expired" });
  });

  it("GET /api returns the plain 404", async () => {
    const res = await call("/api");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("404 Not Found");
  });

  it("stops tracking at the free monthly cap and tracks just under it", async () => {
    db.profiles.push(
      { id: "cap", plan: "free", links_limit: 10 },
      { id: "under", plan: "free", links_limit: 10 },
    );
    db.monthlyClicks = { cap: 10000, under: 9999 };
    seed(url("capped1", { user_id: "cap" }));
    seed(url("under12", { user_id: "under" }));

    expect((await call("/capped1")).status).toBe(302);
    expect(db.url_scans).toHaveLength(0);

    expect((await call("/under12")).status).toBe(302);
    expect(db.url_scans).toHaveLength(1);
    expect(db.url_scans[0].short_code).toBe("under12");
  });

  it("GET /api/resolve/:code returns the long url or 404", async () => {
    seed(url("res1234"));
    const ok = await call("/api/resolve/res1234");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      short_code: "res1234",
      long_url: "https://example.com/a",
    });
    const missing = await call("/api/resolve/nope123");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "Not found" });
  });

  it("POST /api/shorten/anonymous creates a 7 day link", async () => {
    const res = await anonymous("https://example.com/long");
    expect(res.status).toBe(201);
    const body = await res.json<Record<string, string>>();
    expect(Object.keys(body).sort()).toEqual([
      "expires_at",
      "long_url",
      "short_code",
      "short_url",
    ]);
    expect(body.short_code).toMatch(/^[0-9A-Za-z]{7}$/);
    expect(body.short_url).toBe(`https://q.nazarf.dev/${body.short_code}`);
    expect(
      Math.abs(Date.parse(body.expires_at) - (Date.now() + 7 * 86400000)),
    ).toBeLessThan(60000);
    expect(db.urls.at(-1)?.user_id).toBeNull();
  });

  it("rate limits the 6th anonymous create from one ip", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await anonymous("https://example.com")).status).toBe(201);
    }
    const res = await anonymous("https://example.com");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "Rate limit exceeded. Try again in an hour.",
    });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("rejects an ftp url on anonymous create", async () => {
    const res = await anonymous("ftp://example.com/file");
    expect(res.status).toBe(400);
  });
});
