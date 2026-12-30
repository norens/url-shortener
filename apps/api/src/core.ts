import { createCore } from "@nazarf/qurl-core";
import { hooks } from "./hooks";
import { createSupabaseClient } from "./lib/supabase";
import type { Env } from "./types";

export const core = createCore<Env>({
  shortUrlBase: (env) => env.SHORT_URL_BASE,
  previewUrl: (env, code) => `${env.WEB_URL}/p/${code}`,
  deps: (env) => ({
    supabase: createSupabaseClient(
      env.SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
    ),
    kv: env.URL_CACHE,
  }),
  hooks,
});
