export const PLAN_LIMITS = {
  free: {
    links: 20,
    clicks_per_month: 10_000,
    analytics_retention_days: 30,
  },
  pro: {
    links: 500,
    clicks_per_month: 100_000,
    analytics_retention_days: 365,
  },
  business: {
    links: -1,
    clicks_per_month: -1,
    analytics_retention_days: -1,
  },
} as const;

export const ANONYMOUS_LINK_EXPIRY_DAYS = 7;
export const ANONYMOUS_RATE_LIMIT = 5;
export const ANONYMOUS_RATE_LIMIT_WINDOW = 3600;

export const SHORT_URL_BASE = "https://api.qurl.nazarf.dev";
