import type { SupabaseClient } from "@supabase/supabase-js";

export type Deps = { supabase: SupabaseClient; kv: KVNamespace };

export type CoreDeps = Deps & { shortUrlBase: string };
