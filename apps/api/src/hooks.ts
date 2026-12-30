import {
  type CoreHooks,
  LimitReachedError,
  RateLimitError,
  urlRepository,
} from "@nazarf/qurl-core";
import type { Profile } from "@qurl/shared";
import { PLAN_LIMITS } from "@qurl/shared";
import * as cacheRepo from "./repositories/cache.repository";
import * as profileRepo from "./repositories/profile.repository";
import * as scanRepo from "./repositories/scan.repository";

export const hooks: CoreHooks = {
  async beforeCreate({ deps, userId }) {
    if (userId === null) {
      return;
    }

    // Per-user rate limit: 20 requests per hour
    const rl = await cacheRepo.checkRateLimit(deps.kv, userId, 20, 3600);
    if (!rl.allowed) {
      throw new RateLimitError(
        "Rate limit exceeded. Try again in an hour.",
        rl.retryAfter,
      );
    }

    // Check user's link count against limit
    const [{ count }, { data: profile }] = await Promise.all([
      urlRepository.countByUser(deps.supabase, userId),
      profileRepo.findPlanAndLimit(deps.supabase, userId),
    ]);

    if (profile && count !== null && count >= profile.links_limit) {
      throw new LimitReachedError(
        `You have reached the limit of ${profile.links_limit} links.`,
      );
    }
  },

  /**
   * Determine whether a click should be tracked based on the owner's plan limits.
   * Anonymous links (no user_id) are always tracked.
   * Enforcement is per-user (monthly aggregate across all links), not per-link.
   * Uses KV cache to avoid DB queries on every request.
   */
  async shouldTrackClick({ deps, userId }) {
    const { kv, supabase } = deps;

    // Anonymous links: always track
    if (!userId) {
      return true;
    }

    // Check per-user KV cache for previous enforcement decision
    const cachedDecision = await cacheRepo.getUserClicksCheck(kv, userId);
    if (cachedDecision === "skip") return false;
    if (cachedDecision === "track") return true;

    // Cache miss — query DB for plan and current monthly click count
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );

    const [profileResult, monthlyClicksResult] = await Promise.all([
      profileRepo.findPlan(supabase, userId),
      scanRepo.countUserMonthlyClicks(supabase, userId, monthStart),
    ]);

    const plan = (profileResult.data?.plan ?? "free") as Profile["plan"];
    const monthlyClicks: number = monthlyClicksResult.data ?? 0;
    const limit = PLAN_LIMITS[plan].clicks_per_month;

    // Unlimited plan
    if (limit === -1) {
      await cacheRepo.setUserClicksCheck(kv, userId, "track");
      return true;
    }

    // Over limit
    if (monthlyClicks >= limit) {
      await cacheRepo.setUserClicksCheck(kv, userId, "skip");
      return false;
    }

    // Under limit
    await cacheRepo.setUserClicksCheck(kv, userId, "track");
    return true;
  },

  async analyticsRetentionDays({ deps, userId }) {
    const { data: profile } = await profileRepo.findPlan(deps.supabase, userId);
    const plan = (profile?.plan as keyof typeof PLAN_LIMITS) ?? "free";
    return PLAN_LIMITS[plan].analytics_retention_days;
  },
};
