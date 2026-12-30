import type {
  PostgrestSingleResponse,
  SupabaseClient,
} from "@supabase/supabase-js";
import type { Url } from "../types/index.js";

const ALLOWED_SORT_COLUMNS = [
  "created_at",
  "updated_at",
  "short_code",
  "long_url",
  "title",
] as const;

const LINK_COLUMNS =
  "id, short_code, long_url, title, is_active, expires_at, created_at, updated_at, click_totals(total_clicks)";

function ilikeContains(column: string, text: string) {
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  return `${column}.ilike."${pattern.replace(/[\\"]/g, "\\$&")}"`;
}

export async function findForRedirect(supabase: SupabaseClient, code: string) {
  return supabase
    .from("urls")
    .select("long_url, expires_at, is_active, user_id")
    .eq("short_code", code)
    .single();
}

export async function findWithOwnership(
  supabase: SupabaseClient,
  code: string,
) {
  return supabase
    .from("urls")
    .select("user_id, created_at")
    .eq("short_code", code)
    .single();
}

export async function findWithClicks(supabase: SupabaseClient, code: string) {
  return supabase
    .from("urls")
    .select(`user_id, ${LINK_COLUMNS}` as const)
    .eq("short_code", code)
    .single();
}

export async function countByUser(supabase: SupabaseClient, userId: string) {
  return supabase
    .from("urls")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);
}

export async function codeExists(supabase: SupabaseClient, code: string) {
  const { data } = await supabase
    .from("urls")
    .select("short_code")
    .eq("short_code", code)
    .single();
  return !!data;
}

export async function insert(
  supabase: SupabaseClient,
  row: {
    user_id: string | null;
    short_code: string;
    long_url: string;
    title?: string | null;
    expires_at?: string | null;
  },
) {
  return supabase.from("urls").insert(row).select().single();
}

export async function update(
  supabase: SupabaseClient,
  code: string,
  updates: Record<string, unknown>,
  userId?: string,
) {
  let query = supabase
    .from("urls")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("short_code", code);
  if (userId !== undefined) query = query.eq("user_id", userId);
  return query.select().single();
}

export async function deactivate(
  supabase: SupabaseClient,
  code: string,
  userId?: string,
): Promise<PostgrestSingleResponse<Url | null>> {
  const query = supabase
    .from("urls")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("short_code", code);
  if (userId === undefined) return query;
  return query.eq("user_id", userId).select().single();
}

export interface ListOptions {
  page: number;
  perPage: number;
  search: string;
  sort: string;
  ascending: boolean;
}

export async function listPaginated(
  supabase: SupabaseClient,
  userId: string,
  opts: ListOptions,
) {
  const offset = (opts.page - 1) * opts.perPage;
  const sortColumn = (ALLOWED_SORT_COLUMNS as readonly string[]).includes(
    opts.sort,
  )
    ? opts.sort
    : "created_at";

  let query = supabase
    .from("urls")
    .select(LINK_COLUMNS, { count: "exact" })
    .eq("user_id", userId);

  if (opts.search) {
    query = query.or(
      ["long_url", "title", "short_code"]
        .map((column) => ilikeContains(column, opts.search))
        .join(","),
    );
  }

  query = query
    .order(sortColumn, { ascending: opts.ascending })
    .range(offset, offset + opts.perPage - 1);

  return query;
}
