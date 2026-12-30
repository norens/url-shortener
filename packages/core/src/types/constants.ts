import type { AnalyticsPeriod } from "./models.js";

export const BASE62_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export const SHORT_CODE_LENGTH = 7;
export const MAX_ALIAS_LENGTH = 50;
export const RESERVED_CODES = ["api", "health"];
export const ALIAS_REGEX = /^[a-zA-Z0-9_-]+$/;

export const CACHE_TTL_SECONDS = 86400;
export const MAX_COLLISION_RETRIES = 3;

export const PERIOD_DAYS: Record<AnalyticsPeriod, number | null> = {
  "24h": 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
  all: null,
};
