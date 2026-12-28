import { urlRepository } from "@qurl/core";
import * as profileRepo from "../repositories/profile.repository";
import type { Deps } from "../types";

export async function getProfile(deps: Deps, userId: string) {
  const [{ data: profile }, { count }] = await Promise.all([
    profileRepo.findPlanAndLimit(deps.supabase, userId),
    urlRepository.countByUser(deps.supabase, userId),
  ]);

  return {
    plan: profile?.plan ?? "free",
    links_count: count ?? 0,
    links_limit: profile?.links_limit ?? 20,
  };
}
