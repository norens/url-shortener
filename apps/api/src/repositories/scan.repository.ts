import type { createSupabaseClient } from "../lib/supabase";

type SupabaseClient = ReturnType<typeof createSupabaseClient>;

export async function countUserMonthlyClicks(
  supabase: SupabaseClient,
  userId: string,
  monthStart: Date,
) {
  return supabase.rpc("count_user_monthly_clicks", {
    p_user_id: userId,
    p_month_start: monthStart.toISOString(),
  });
}
