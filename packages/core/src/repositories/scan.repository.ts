import type { SupabaseClient } from "@supabase/supabase-js";
import type { UrlScan } from "../types/index.js";

export async function insertScan(
  supabase: SupabaseClient,
  scan: {
    short_code: string;
    country: string | null;
    city: string | null;
    user_agent: string | null;
    referer: string | null;
    device_type: string;
  },
) {
  return supabase.from("url_scans").insert(scan);
}

export async function findByCodeSince(
  supabase: SupabaseClient,
  code: string,
  sinceDate: Date | null,
) {
  let query = supabase
    .from("url_scans")
    .select("*")
    .eq("short_code", code)
    .order("scanned_at", { ascending: false });

  if (sinceDate) {
    query = query.gte("scanned_at", sinceDate.toISOString());
  }

  return query;
}

type Tally = { value: string; clicks: number };

export type LinkAnalytics = {
  period_clicks: number;
  earliest_scan_at: string | null;
  buckets: { key: string; clicks: number }[];
  top_countries: Tally[];
  top_cities: Tally[];
  top_referers?: Tally[];
  devices: Tally[];
  recent_scans: UrlScan[];
};

export async function getLinkAnalytics(
  supabase: SupabaseClient,
  code: string,
  since: Date | null,
  hourly: boolean,
) {
  return supabase.rpc("get_link_analytics", {
    p_code: code,
    p_since: since?.toISOString() ?? null,
    p_hourly: hourly,
  });
}
