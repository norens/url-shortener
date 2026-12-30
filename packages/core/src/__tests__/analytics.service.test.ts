import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../repositories/url.repository.js", () => ({
  findWithOwnership: vi.fn(),
}));

vi.mock("../repositories/click-total.repository.js", () => ({
  findByCode: vi.fn(),
}));

vi.mock("../repositories/scan.repository.js", () => ({
  getLinkAnalytics: vi.fn(),
}));

import type { CoreDeps } from "../deps.js";
import { InternalError } from "../errors/index.js";
import * as clickTotalRepo from "../repositories/click-total.repository.js";
import * as scanRepo from "../repositories/scan.repository.js";
import * as urlRepo from "../repositories/url.repository.js";
import {
  buildBuckets,
  clampPeriodToRetention,
  computeSinceDate,
  getAnalytics,
} from "../services/analytics.service.js";

describe("computeSinceDate", () => {
  it('returns null for "all" period', () => {
    expect(computeSinceDate("all")).toBeNull();
  });

  it('returns a Date ~24h ago for "24h"', () => {
    const result = computeSinceDate("24h");
    expect(result).toBeInstanceOf(Date);
    const diffMs = Date.now() - result!.getTime();
    // Should be approximately 1 day (86400000 ms), allow 1 second tolerance
    expect(diffMs).toBeGreaterThan(86400000 - 1000);
    expect(diffMs).toBeLessThan(86400000 + 1000);
  });

  it('returns a Date ~7 days ago for "7d"', () => {
    const result = computeSinceDate("7d");
    expect(result).toBeInstanceOf(Date);
    const diffMs = Date.now() - result!.getTime();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    expect(diffMs).toBeGreaterThan(sevenDaysMs - 1000);
    expect(diffMs).toBeLessThan(sevenDaysMs + 1000);
  });

  it('returns a Date ~30 days ago for "30d"', () => {
    const result = computeSinceDate("30d");
    expect(result).toBeInstanceOf(Date);
    const diffMs = Date.now() - result!.getTime();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    expect(diffMs).toBeGreaterThan(thirtyDaysMs - 1000);
    expect(diffMs).toBeLessThan(thirtyDaysMs + 1000);
  });
});

describe("clampPeriodToRetention", () => {
  it("returns requested period when retention is -1 (unlimited)", () => {
    expect(clampPeriodToRetention("all", -1)).toBe("all");
    expect(clampPeriodToRetention("365d", -1)).toBe("365d");
    expect(clampPeriodToRetention("7d", -1)).toBe("7d");
  });

  it('clamps "all" to "30d" when retention is 30', () => {
    expect(clampPeriodToRetention("all", 30)).toBe("30d");
  });

  it('returns "7d" unchanged when retention is 30', () => {
    expect(clampPeriodToRetention("7d", 30)).toBe("7d");
  });

  it('clamps "365d" to "90d" when retention is 90', () => {
    expect(clampPeriodToRetention("365d", 90)).toBe("90d");
  });
});

describe("buildBuckets", () => {
  it('creates hourly buckets for "24h" period', () => {
    const linkCreatedAt = new Date(Date.now() - 48 * 60 * 60 * 1000); // 2 days ago
    const buckets = buildBuckets("24h", linkCreatedAt, null);

    // Should have up to 24 hourly buckets
    expect(buckets.size).toBeGreaterThan(0);
    expect(buckets.size).toBeLessThanOrEqual(25); // 24 hours + possible partial

    // All keys should be in YYYY-MM-DDTHH format
    for (const key of buckets.keys()) {
      expect(key).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}$/);
    }

    // All values should be 0 (no scans provided)
    for (const value of buckets.values()) {
      expect(value).toBe(0);
    }
  });

  it('creates daily buckets for "7d" period', () => {
    const linkCreatedAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days ago
    const buckets = buildBuckets("7d", linkCreatedAt, null);

    // Should have 7 daily buckets
    expect(buckets.size).toBe(7);

    // All keys should be in YYYY-MM-DD format
    for (const key of buckets.keys()) {
      expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("clamps buckets to link creation date", () => {
    // Link created 3 days ago, but requesting 7d
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    threeDaysAgo.setUTCHours(0, 0, 0, 0);

    const buckets = buildBuckets("7d", threeDaysAgo, null);

    // Should have 4 days (3 days ago, 2 days ago, yesterday, today)
    expect(buckets.size).toBe(4);

    // First bucket date should be the link creation date
    const firstKey = Array.from(buckets.keys())[0];
    expect(firstKey).toBe(threeDaysAgo.toISOString().slice(0, 10));
  });
});

describe("getAnalytics over get_link_analytics", () => {
  const NOW = new Date("2026-12-28T15:30:00.000Z");
  const deps = {
    supabase: {},
    kv: {},
    shortUrlBase: "https://s.example",
  } as unknown as CoreDeps;

  function stubLink(analytics: Record<string, unknown>) {
    vi.mocked(urlRepo.findWithOwnership).mockResolvedValue({
      data: { user_id: "u1", created_at: "2026-11-01T00:00:00.000Z" },
    } as never);
    vi.mocked(clickTotalRepo.findByCode).mockResolvedValue({
      data: { total_clicks: 2000 },
    } as never);
    vi.mocked(scanRepo.getLinkAnalytics).mockResolvedValue({
      data: {
        period_clicks: 0,
        earliest_scan_at: null,
        buckets: [],
        top_countries: [],
        top_cities: [],
        devices: [],
        recent_scans: [],
        ...analytics,
      },
      error: null,
    } as never);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("maps a 1500-click RPC result to period_clicks 1500 and fills missing days with 0", async () => {
    const scan = {
      id: 1,
      short_code: "abc1234",
      scanned_at: "2026-12-28T15:00:00+00:00",
      country: "UA",
      city: "Kyiv",
      user_agent: null,
      referer: null,
      device_type: "mobile",
    };
    stubLink({
      period_clicks: 1500,
      earliest_scan_at: "2026-11-02T00:00:00+00:00",
      buckets: [
        { key: "2026-12-26", clicks: 500 },
        { key: "2026-12-28", clicks: 1000 },
      ],
      top_countries: [
        { value: "UA", clicks: 900 },
        { value: "PL", clicks: 600 },
      ],
      top_cities: [{ value: "Kyiv", clicks: 900 }],
      top_referers: [
        { value: "", clicks: 2 },
        { value: "t.me", clicks: 1 },
      ],
      devices: [
        { value: "mobile", clicks: 1000 },
        { value: "desktop", clicks: 400 },
        { value: "unknown", clicks: 60 },
        { value: "tv", clicks: 40 },
      ],
      recent_scans: [scan],
    });

    const res = await getAnalytics(deps, "u1", "abc1234", "7d", {});

    expect(scanRepo.getLinkAnalytics).toHaveBeenCalledWith(
      deps.supabase,
      "abc1234",
      new Date(NOW.getTime() - 7 * 86400000),
      false,
    );
    expect(res).toEqual({
      short_code: "abc1234",
      total_clicks: 2000,
      clicks_today: 1000,
      period: "7d",
      period_clicks: 1500,
      daily_clicks: [
        { date: "2026-12-22", clicks: 0 },
        { date: "2026-12-23", clicks: 0 },
        { date: "2026-12-24", clicks: 0 },
        { date: "2026-12-25", clicks: 0 },
        { date: "2026-12-26", clicks: 500 },
        { date: "2026-12-27", clicks: 0 },
        { date: "2026-12-28", clicks: 1000 },
      ],
      top_countries: [
        { country: "UA", clicks: 900 },
        { country: "PL", clicks: 600 },
      ],
      top_cities: [{ city: "Kyiv", clicks: 900 }],
      top_referers: [
        { referer: null, clicks: 2 },
        { referer: "t.me", clicks: 1 },
      ],
      devices: { mobile: 1000, desktop: 400, tablet: 0, unknown: 100 },
      recent_scans: [scan],
    });
  });

  it("buildBuckets('all', created, null) starts at link creation; with earliestScanAt it starts at that day", () => {
    const created = new Date("2026-12-01T10:00:00.000Z");

    const fromCreation = [...buildBuckets("all", created, null).keys()];
    expect(fromCreation[0]).toBe("2026-12-01");
    expect(fromCreation).toHaveLength(28);

    const fromScan = [
      ...buildBuckets("all", created, "2026-12-20T08:00:00+00:00").keys(),
    ];
    expect(fromScan[0]).toBe("2026-12-20");
    expect(fromScan).toHaveLength(9);
  });

  it("24h: hourly keys, clicks_today sums today's hours", async () => {
    stubLink({
      period_clicks: 12,
      buckets: [
        { key: "2026-12-27T20", clicks: 5 },
        { key: "2026-12-28T09", clicks: 3 },
        { key: "2026-12-28T15", clicks: 4 },
      ],
    });

    const res = await getAnalytics(deps, "u1", "abc1234", "24h", {});

    expect(scanRepo.getLinkAnalytics).toHaveBeenCalledWith(
      deps.supabase,
      "abc1234",
      new Date(NOW.getTime() - 86400000),
      true,
    );
    expect(res.daily_clicks).toHaveLength(24);
    expect(res.daily_clicks[0]).toEqual({ date: "2026-12-27T16", clicks: 0 });
    expect(res.daily_clicks.filter((d) => d.clicks > 0)).toEqual([
      { date: "2026-12-27T20", clicks: 5 },
      { date: "2026-12-28T09", clicks: 3 },
      { date: "2026-12-28T15", clicks: 4 },
    ]);
    expect(res.clicks_today).toBe(7);
    expect(res.period_clicks).toBe(12);
    expect(res.top_referers).toEqual([]);
  });

  it("throws InternalError when get_link_analytics returns an error", async () => {
    stubLink({});
    vi.mocked(scanRepo.getLinkAnalytics).mockResolvedValue({
      data: null,
      error: { message: "function get_link_analytics does not exist" },
    } as never);

    await expect(getAnalytics(deps, "u1", "abc1234", "7d", {})).rejects.toThrow(
      InternalError,
    );
  });
});
