import type { CoreDeps } from "../deps.js";
import {
  ForbiddenError,
  InternalError,
  NotFoundError,
} from "../errors/index.js";
import type { CoreHooks } from "../hooks.js";
import { throwIfReadFailed } from "../lib/database.js";
import * as clickTotalRepository from "../repositories/click-total.repository.js";
import * as scanRepository from "../repositories/scan.repository.js";
import * as urlRepository from "../repositories/url.repository.js";
import type { AnalyticsPeriod, AnalyticsResponse } from "../types/index.js";
import { PERIOD_DAYS } from "../types/index.js";

const VALID_PERIODS: AnalyticsPeriod[] = [
  "24h",
  "7d",
  "30d",
  "90d",
  "365d",
  "all",
];

// --- Helpers (exported for testing) ---

export function clampPeriodToRetention(
  requested: AnalyticsPeriod,
  retentionDays: number,
): AnalyticsPeriod {
  if (retentionDays === -1) {
    return requested;
  }

  const requestedDays = PERIOD_DAYS[requested];

  // 'all' has null days — clamp to the largest period within retention
  if (requestedDays === null || requestedDays > retentionDays) {
    // Find the largest period that fits within retention
    const allowed = VALID_PERIODS.filter((p) => {
      const days = PERIOD_DAYS[p];
      return days !== null && days <= retentionDays;
    });
    // Periods are ordered smallest to largest in VALID_PERIODS, pick the last
    return allowed.length > 0 ? allowed[allowed.length - 1] : "7d";
  }

  return requested;
}

/**
 * Compute the "since" Date for a given period.
 * Returns null for 'all' (no lower bound).
 */
export function computeSinceDate(period: AnalyticsPeriod): Date | null {
  const days = PERIOD_DAYS[period];
  if (days === null) return null;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/**
 * Build the time-series buckets for daily_clicks.
 * - 24h: 24 hourly buckets (format YYYY-MM-DDTHH)
 * - 7d/30d/90d/365d: daily buckets (format YYYY-MM-DD)
 * - all: daily buckets from the earliest scan to today
 */
export function buildBuckets(
  period: AnalyticsPeriod,
  linkCreatedAt: Date,
  earliestScanAt: string | null,
): Map<string, number> {
  const map = new Map<string, number>();
  const now = new Date();

  if (period === "24h") {
    // Hourly buckets — clamp start to link creation
    const periodStart = new Date(now.getTime() - 23 * 60 * 60 * 1000);
    const start = linkCreatedAt > periodStart ? linkCreatedAt : periodStart;
    const startHour = new Date(start);
    startHour.setMinutes(0, 0, 0);

    const cursor = new Date(startHour);
    while (cursor <= now) {
      const key = cursor.toISOString().slice(0, 13); // YYYY-MM-DDTHH
      map.set(key, 0);
      cursor.setTime(cursor.getTime() + 60 * 60 * 1000);
    }
  } else {
    // Daily buckets — compute period start, then clamp to link creation
    let periodStart: Date;
    const days = PERIOD_DAYS[period];

    if (days !== null) {
      periodStart = new Date(now);
      periodStart.setDate(periodStart.getDate() - (days - 1));
    } else {
      // 'all': start from earliest scan or link creation
      periodStart = new Date(earliestScanAt ?? linkCreatedAt);
    }

    // Clamp: don't show days before the link existed
    const start = linkCreatedAt > periodStart ? linkCreatedAt : periodStart;
    start.setUTCHours(0, 0, 0, 0);

    const end = new Date(now);
    end.setUTCHours(0, 0, 0, 0);

    const cursor = new Date(start);
    while (cursor <= end) {
      map.set(cursor.toISOString().slice(0, 10), 0);
      cursor.setDate(cursor.getDate() + 1);
    }

    // Ensure at least today is present
    if (map.size === 0) {
      map.set(now.toISOString().slice(0, 10), 0);
    }
  }

  return map;
}

// --- Public service function ---

export async function getAnalytics(
  deps: CoreDeps,
  userId: string,
  code: string,
  requestedPeriod: string | undefined,
  hooks: CoreHooks,
): Promise<AnalyticsResponse> {
  // Validate period
  const validatedPeriod: AnalyticsPeriod =
    requestedPeriod &&
    VALID_PERIODS.includes(requestedPeriod as AnalyticsPeriod)
      ? (requestedPeriod as AnalyticsPeriod)
      : "7d";

  const [{ data: url, error: readError }, retentionDays] = await Promise.all([
    urlRepository.findWithOwnership(deps.supabase, code),
    hooks.analyticsRetentionDays?.({ deps, userId }) ?? -1,
  ]);

  throwIfReadFailed(readError);
  if (!url) {
    throw new NotFoundError("Link not found");
  }

  if (url.user_id !== userId) {
    throw new ForbiddenError();
  }

  const period = clampPeriodToRetention(validatedPeriod, retentionDays);

  // Compute date range
  const sinceDate = computeSinceDate(period);

  const [{ data: clickTotal }, { data, error }] = await Promise.all([
    clickTotalRepository.findByCode(deps.supabase, code),
    scanRepository.getLinkAnalytics(
      deps.supabase,
      code,
      sinceDate,
      period === "24h",
    ),
  ]);

  if (error || !data) {
    throw new InternalError("Failed to fetch analytics");
  }

  const analytics = data as scanRepository.LinkAnalytics;

  // Build time-series buckets
  const linkCreatedAt = new Date(url.created_at);
  const dailyMap = buildBuckets(
    period,
    linkCreatedAt,
    analytics.earliest_scan_at,
  );

  for (const { key, clicks } of analytics.buckets) {
    if (dailyMap.has(key)) {
      dailyMap.set(key, clicks);
    }
  }

  const dailyClicks = Array.from(dailyMap.entries())
    .map(([date, clicks]) => ({ date, clicks }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Today's clicks
  const today = new Date().toISOString().slice(0, 10);
  const clicksToday =
    period === "24h"
      ? // Sum all hourly buckets that fall on today
        Array.from(dailyMap.entries())
          .filter(([key]) => key.startsWith(today))
          .reduce((sum, [, v]) => sum + v, 0)
      : (dailyMap.get(today) ?? 0);

  // Period clicks — total scans in the selected period
  const periodClicks = analytics.period_clicks;

  // Top countries & cities
  const topCountries = analytics.top_countries.map(({ value, clicks }) => ({
    country: value,
    clicks,
  }));
  const topCities = analytics.top_cities.map(({ value, clicks }) => ({
    city: value,
    clicks,
  }));

  const topReferers = (analytics.top_referers ?? []).map(
    ({ value, clicks }) => ({
      referer: value || null,
      clicks,
    }),
  );

  // Device breakdown
  const devices = { mobile: 0, desktop: 0, tablet: 0, unknown: 0 };
  for (const { value, clicks } of analytics.devices) {
    const dt = value as keyof typeof devices;
    if (dt in devices) {
      devices[dt] += clicks;
    } else {
      devices.unknown += clicks;
    }
  }

  // Recent scans
  const recentScans = analytics.recent_scans;

  return {
    short_code: code,
    total_clicks: clickTotal?.total_clicks ?? 0,
    clicks_today: clicksToday,
    daily_clicks: dailyClicks,
    top_countries: topCountries,
    top_cities: topCities,
    top_referers: topReferers,
    devices,
    recent_scans: recentScans,
    period,
    period_clicks: periodClicks,
  };
}
