import { createCore } from "@nazarf/qurl-core";
import { SHORT_URL_BASE } from "@qurl/shared";
import { hooks } from "./hooks";
import { createSupabaseClient } from "./lib/supabase";
import type { Env } from "./types";

export const core = createCore<Env>({
  shortUrlBase: () => SHORT_URL_BASE,
  deps: (env) => ({
    supabase: createSupabaseClient(
      env.SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
    ),
    kv: env.URL_CACHE,
  }),
  hooks,
});
