# @qurl/core

Redirect, links, clicks and analytics engine extracted from [Qurl](https://github.com/norens/url-shortener). It is a set of Hono routes for Cloudflare Workers, backed by Supabase (Postgres) and a KV namespace.

## Install

```bash
pnpm add @qurl/core hono zod @supabase/supabase-js
```

`hono`, `zod` and `@supabase/supabase-js` are peer dependencies. The package is ESM only.

## Usage

```ts
import { createCore } from "@qurl/core";
import { hooks } from "./hooks";

export const core = createCore<Env>({
  shortUrlBase: () => "https://sho.rt",
  deps: (env) => ({
    supabase: createSupabaseClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY),
    kv: env.URL_CACHE,
  }),
  hooks,
});

app.onError(core.errorHandler);
app.route("/", core.routes.links);
app.route("/", core.routes.analytics);
app.route("/", core.routes.redirect);
```

The links and analytics routes expect your auth middleware to set `userId` on the Hono context (see `CoreVariables`). Mount the redirect routes last, because they catch every path.

## Hooks

All hooks are optional and receive `deps` (`supabase`, `kv`, `shortUrlBase`).

| Hook | Default | Purpose |
| --- | --- | --- |
| `beforeCreate({ deps, userId, input })` | does nothing | Throw (for example `LimitReachedError`, `RateLimitError`) to reject link creation. |
| `shouldTrackClick({ deps, userId })` | tracks every click | Return `false` to skip recording a click. |
| `analyticsRetentionDays({ deps, userId })` | `-1` (unlimited) | Number of days of analytics a user can see. |

## Migrations

`migrations/0001_core.sql` creates `urls`, `click_totals`, `url_scans`, their indexes, the `handle_new_url` trigger and the `increment_clicks` function. Row level security is enabled on all three tables without policies, so only the `service_role` key reaches them, and `increment_clicks` is executable by `service_role` only.

Copy each migration from `node_modules/@qurl/core/migrations/` into your app's `supabase/migrations/` under your own number. Later core versions add new numbered files; copy the new ones when you upgrade. `urls.user_id` is a plain nullable `UUID` with no foreign key, so it can point at whatever user table your app has.

## KV caching

Redirect targets are cached in KV. KV is eventually consistent, so an edit or a deleted link can take about a minute to reach every location.

## Design

See the [design spec](https://github.com/norens/url-shortener/blob/main/docs/superpowers/specs/2026-12-28-qurl-core-design.md).
