import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../repositories/url.repository.js", () => ({
  codeExists: vi.fn(async () => false),
  findForRedirect: vi.fn(),
  findWithClicks: vi.fn(),
  insert: vi.fn(async () => ({
    data: { title: null, created_at: "2026-01-01T00:00:00.000Z" },
    error: null,
  })),
  update: vi.fn(async () => ({ data: { short_code: "abc1234" }, error: null })),
  findWithOwnership: vi.fn(async () => ({
    data: {
      user_id: "u1",
      created_at: new Date(Date.now() - 400 * 86400000).toISOString(),
    },
  })),
}));

vi.mock("../repositories/cache.repository.js", () => ({
  getCachedUrl: vi.fn(async () => ({
    long_url: "https://example.com/dest",
    expires_at: null,
    is_active: true,
    user_id: "owner",
  })),
  setCachedUrl: vi.fn(async () => undefined),
  deleteCachedUrl: vi.fn(async () => undefined),
}));

vi.mock("../repositories/scan.repository.js", () => ({
  insertScan: vi.fn(async () => ({ error: null })),
  getLinkAnalytics: vi.fn(async () => ({
    data: {
      period_clicks: 0,
      earliest_scan_at: null,
      buckets: [],
      top_countries: [],
      top_cities: [],
      devices: [],
      recent_scans: [],
    },
    error: null,
  })),
}));

vi.mock("../repositories/click-total.repository.js", () => ({
  increment: vi.fn(async () => ({ error: null })),
  findByCode: vi.fn(async () => ({ data: { total_clicks: 0 } })),
}));

import {
  AppError,
  type CoreHooks,
  type CoreVariables,
  createCore,
  type Deps,
  LimitReachedError,
} from "../index.js";
import * as cacheRepo from "../repositories/cache.repository.js";
import * as clickTotalRepo from "../repositories/click-total.repository.js";
import * as scanRepo from "../repositories/scan.repository.js";
import * as urlRepo from "../repositories/url.repository.js";

type TestEnv = { SHORT_URL_BASE: string };

const env: TestEnv = { SHORT_URL_BASE: "https://s.example" };
const deps = { supabase: {}, kv: {} } as unknown as Deps;

function mount(
  hooks?: CoreHooks,
  previewUrl?: (env: TestEnv, code: string) => string,
  forwardQuery?: boolean,
) {
  const core = createCore<TestEnv>({
    shortUrlBase: (e) => e.SHORT_URL_BASE,
    deps: () => deps,
    hooks,
    previewUrl,
    forwardQuery,
  });
  const app = new Hono<{ Bindings: TestEnv; Variables: CoreVariables }>();
  app.onError(core.errorHandler);
  app.use("/api/*", async (c, next) => {
    c.set("userId", "u1");
    await next();
  });
  app.route("/", core.routes.links);
  app.route("/", core.routes.analytics);
  app.route("/", core.routes.redirect);
  return app;
}

async function call(
  app: ReturnType<typeof mount>,
  path: string,
  init?: RequestInit,
) {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => pending.push(p),
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
  const res = await app.request(path, init, env, ctx);
  await Promise.all(pending);
  return res;
}

const send = (
  app: ReturnType<typeof mount>,
  method: string,
  path: string,
  body: unknown,
) =>
  call(app, path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const create = (app: ReturnType<typeof mount>) =>
  send(app, "POST", "/api/shorten", { long_url: "https://example.com" });

let errorSpy: ReturnType<typeof vi.spyOn> | undefined;

describe("createCore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    errorSpy?.mockRestore();
    errorSpy = undefined;
  });

  it("calls beforeCreate with userId and input, and a thrown LimitReachedError becomes 429 through the routes", async () => {
    const beforeCreate = vi.fn(async () => {
      throw new LimitReachedError("Too many links");
    });
    const res = await create(mount({ beforeCreate }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "Too many links" });
    expect(beforeCreate).toHaveBeenCalledWith({
      deps: { ...deps, shortUrlBase: "https://s.example" },
      userId: "u1",
      input: { userId: "u1", long_url: "https://example.com" },
    });
    expect(urlRepo.insert).not.toHaveBeenCalled();
  });

  it("records no scan when shouldTrackClick resolves false, and still answers 302", async () => {
    const shouldTrackClick = vi.fn(async () => false);
    const res = await call(mount({ shouldTrackClick }), "/abc1234");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://example.com/dest");
    expect(shouldTrackClick).toHaveBeenCalledWith({
      deps: { ...deps, shortUrlBase: "https://s.example" },
      userId: "owner",
    });
    expect(scanRepo.insertScan).not.toHaveBeenCalled();
  });

  it("tracks the click when shouldTrackClick rejects", async () => {
    const shouldTrackClick = vi.fn(async () => {
      throw new Error("enforcement down");
    });
    const res = await call(mount({ shouldTrackClick }), "/abc1234");
    expect(res.status).toBe(302);
    expect(scanRepo.insertScan).toHaveBeenCalledTimes(1);
  });

  it("answers 302 and tracks the click when shouldTrackClick throws synchronously", async () => {
    const shouldTrackClick = () => {
      throw new Error("sync failure");
    };
    const res = await call(mount({ shouldTrackClick }), "/abc1234");
    expect(res.status).toBe(302);
    expect(scanRepo.insertScan).toHaveBeenCalledTimes(1);
  });

  it("clamps the analytics period with analyticsRetentionDays (30 → 'all' becomes '30d')", async () => {
    const analyticsRetentionDays = vi.fn(async () => 30);
    const res = await call(
      mount({ analyticsRetentionDays }),
      "/api/analytics/abc1234?period=all",
    );
    expect(res.status).toBe(200);
    expect((await res.json<{ period: string }>()).period).toBe("30d");
    expect(analyticsRetentionDays).toHaveBeenCalledWith({
      deps: { ...deps, shortUrlBase: "https://s.example" },
      userId: "u1",
    });
  });

  it("uses shortUrlBase from config in short_url", async () => {
    const res = await create(mount());
    expect(res.status).toBe(201);
    const body = await res.json<{ short_code: string; short_url: string }>();
    expect(body.short_url).toBe(`https://s.example/${body.short_code}`);
  });

  it("works with no hooks: create succeeds, clicks are tracked, period 'all' stays 'all'", async () => {
    const app = mount();
    expect((await create(app)).status).toBe(201);
    expect((await call(app, "/abc1234")).status).toBe(302);
    expect(scanRepo.insertScan).toHaveBeenCalledTimes(1);
    const analytics = await call(app, "/api/analytics/abc1234?period=all");
    expect((await analytics.json<{ period: string }>()).period).toBe("all");
  });

  it("logs 'click_track_failed' with the code and the error text when insertScan resolves {error}, still 302, and does not retry", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    errorSpy = error;
    vi.mocked(scanRepo.insertScan).mockResolvedValueOnce({
      data: null,
      error: { message: "boom" },
    } as never);
    const res = await call(mount(), "/abc1234");
    expect(res.status).toBe(302);
    expect(error).toHaveBeenCalledWith(
      "click_track_failed",
      expect.objectContaining({
        code: "abc1234",
        error: expect.stringContaining("boom"),
      }),
    );
    expect(scanRepo.insertScan).toHaveBeenCalledTimes(1);
    expect(clickTotalRepo.increment).toHaveBeenCalledTimes(1);
  });

  it("logs 'click_track_failed' when the first tracking attempt and its retry both reject, still 302", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    errorSpy = error;
    vi.mocked(scanRepo.insertScan)
      .mockRejectedValueOnce(new Error("first write down"))
      .mockRejectedValueOnce(new Error("scan write down"));
    const res = await call(mount(), "/abc1234");
    expect(res.status).toBe(302);
    expect(scanRepo.insertScan).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(
      "click_track_failed",
      expect.objectContaining({
        code: "abc1234",
        error: expect.stringContaining("scan write down"),
      }),
    );
  });

  const previewUrl = (e: TestEnv, code: string) =>
    `${e.SHORT_URL_BASE}/p/${code}`;

  it.each([
    "/cv+",
    "/cv%2B",
  ])("redirects %s to the preview address without a lookup or a click", async (path) => {
    const res = await call(mount(undefined, previewUrl), path);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://s.example/p/cv");
    expect(cacheRepo.getCachedUrl).not.toHaveBeenCalled();
    expect(scanRepo.insertScan).not.toHaveBeenCalled();
    expect(clickTotalRepo.increment).not.toHaveBeenCalled();
  });

  it.each([
    "/cv+",
    "/cv%2B",
  ])("answers 404 for %s when no preview address is set", async (path) => {
    const res = await call(mount(), path);
    expect(res.status).toBe(404);
    expect(cacheRepo.getCachedUrl).not.toHaveBeenCalled();
    expect(scanRepo.insertScan).not.toHaveBeenCalled();
  });

  it.each([
    "/api+",
    "/health+",
    "/+",
    "/cv++",
    "/c.v+",
  ])("answers 404 for %s even with a preview address", async (path) => {
    const res = await call(mount(undefined, previewUrl), path);
    expect(res.status).toBe(404);
    expect(cacheRepo.getCachedUrl).not.toHaveBeenCalled();
  });

  describe("validateDestination", () => {
    const validateDestination = vi.fn(async ({ url }: { url: string }) => {
      if (new URL(url).host !== "example.com") {
        throw new AppError(400, "Only example.com links are allowed");
      }
    });

    it("refuses to create a link to a rejected address", async () => {
      const beforeCreate = vi.fn(async () => {});
      const res = await send(
        mount({ validateDestination, beforeCreate }),
        "POST",
        "/api/shorten",
        { long_url: "https://example.com.evil.example" },
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "Only example.com links are allowed",
      });
      expect(beforeCreate).not.toHaveBeenCalled();
      expect(urlRepo.insert).not.toHaveBeenCalled();
    });

    it("refuses to move a link to a rejected address", async () => {
      const res = await send(
        mount({ validateDestination }),
        "PATCH",
        "/api/links/abc1234",
        { long_url: "https://evil.example" },
      );
      expect(res.status).toBe(400);
      expect(urlRepo.update).not.toHaveBeenCalled();
    });

    it("lets allowed addresses through, and is not asked when the address stays", async () => {
      const app = mount({ validateDestination });
      expect((await create(app)).status).toBe(201);
      const patch = (body: unknown) =>
        send(app, "PATCH", "/api/links/abc1234", body);
      expect((await patch({ long_url: "https://example.com/b" })).status).toBe(
        200,
      );
      expect(validateDestination).toHaveBeenCalledTimes(2);
      expect((await patch({ is_active: false })).status).toBe(200);
      expect(validateDestination).toHaveBeenCalledTimes(2);
    });
  });

  it.each([
    [
      "https://e.example/a?c=літо%202027",
      "https://e.example/a?c=%D0%BB%D1%96%D1%82%D0%BE%202027",
    ],
    ["https:/e.example/a", "https://e.example/a"],
  ])("sends a browser to a well-formed address for %s", async (long_url, expected) => {
    vi.mocked(cacheRepo.getCachedUrl).mockResolvedValueOnce({
      long_url,
      expires_at: null,
      is_active: true,
      user_id: "owner",
    });
    const res = await call(mount(), "/cv");
    expect(res.headers.get("Location")).toBe(expected);
  });

  describe("forwardQuery", () => {
    const visit = async (saved: string, path: string, forward?: boolean) => {
      vi.mocked(cacheRepo.getCachedUrl).mockResolvedValueOnce({
        long_url: saved,
        expires_at: null,
        is_active: true,
        user_id: "owner",
      });
      const res = await call(mount(undefined, undefined, forward), path);
      return res.headers.get("Location");
    };

    it.each([
      ["https://e.example/a", "/cv?gclid=1", "https://e.example/a?gclid=1"],
      ["https://e.example/a?", "/cv?gclid=1", "https://e.example/a?gclid=1"],
      [
        "https://e.example/a?q=x%20y&utm_source=saved#top",
        "/cv?utm_source=ad&fbclid=2&t=1&t=2",
        "https://e.example/a?q=x%20y&utm_source=saved&fbclid=2&t=1&t=2#top",
      ],
      [
        "https://e.example/a",
        "/cv?next=a%26b%3Dc%23d",
        "https://e.example/a?next=a%26b%3Dc%23d",
      ],
      ["https://e.example/a", "/cv", "https://e.example/a"],
    ])("sends %s opened as %s to %s", async (saved, path, expected) => {
      expect(await visit(saved, path, true)).toBe(expected);
    });

    it("is off by default", async () => {
      expect(await visit("https://e.example/a", "/cv?gclid=1")).toBe(
        "https://e.example/a",
      );
    });
  });

  describe("when the database fails", () => {
    const failed = { data: null, error: { code: "", message: "fetch failed" } };

    beforeEach(() => {
      vi.mocked(cacheRepo.getCachedUrl).mockResolvedValue(null);
      for (const read of [
        urlRepo.findForRedirect,
        urlRepo.findWithOwnership,
        urlRepo.findWithClicks,
      ]) {
        vi.mocked(read as () => unknown).mockResolvedValue(failed);
      }
    });

    it.each([
      ["GET", "/abc1234", undefined],
      ["GET", "/api/resolve/abc1234", undefined],
      ["GET", "/api/links/abc1234", undefined],
      ["GET", "/api/analytics/abc1234", undefined],
      ["PATCH", "/api/links/abc1234", { is_active: true }],
      ["DELETE", "/api/links/abc1234", undefined],
    ])("%s %s does not claim the link is missing", async (method, path, body) => {
      const res = await send(mount(), method, path, body);
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: "Could not load the link. Try again.",
      });
    });
  });
});
