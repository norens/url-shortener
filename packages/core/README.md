# @nazarf/qurl-core

Redirect, links, clicks and analytics engine extracted from [Qurl](https://github.com/norens/url-shortener). It is a set of Hono routes for Cloudflare Workers, backed by Supabase (Postgres) and a KV namespace.

## Install

```bash
pnpm add @nazarf/qurl-core hono zod @supabase/supabase-js
```

`hono`, `zod` and `@supabase/supabase-js` are peer dependencies. The package is ESM only. The published `.d.ts` files reference Cloudflare types, so the consumer needs `@cloudflare/workers-types` installed and listed in its `tsconfig` `types`.

Pin an exact version (no `^`): the package is pre-1.0 and a minor release can change behaviour or add a migration.

## Usage

```ts
import { createClient } from "@supabase/supabase-js";
import { createCore } from "@nazarf/qurl-core";
import { Hono } from "hono";
import { hooks } from "./hooks";

type Env = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  URL_CACHE: KVNamespace;
};

const createSupabaseClient = (url: string, key: string) =>
  createClient(url, key, { auth: { persistSession: false } });

export const core = createCore<Env>({
  shortUrlBase: () => "https://sho.rt",
  deps: (env) => ({
    supabase: createSupabaseClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY),
    kv: env.URL_CACHE,
  }),
  hooks,
  previewUrl: (_env, code) => `https://sho.rt/preview/${code}`,
});

const app = new Hono<{ Bindings: Env }>();

app.onError(core.errorHandler);
app.route("/", core.routes.links);
app.route("/", core.routes.analytics);
app.route("/", core.routes.redirect);

export default app;
```

The links and analytics routes expect your auth middleware to set `userId` on the Hono context (see `CoreVariables`). Mount the redirect routes last, because they catch every path. The codes `api` and `health` are reserved: they never redirect and cannot be aliases.

`previewUrl` is optional. When set, a short link followed by `+` (`/abc+`) redirects to the address it returns, so your app can show where the link goes. Core does not look up the code or count a click, so that page has to handle unknown codes. Without `previewUrl`, such addresses answer 404.

With `forwardQuery: true`, query parameters on the short link are added to the target address, so ad click IDs such as `gclid` survive the redirect. A parameter the saved address already has is not changed. It is off by default.

`routes.links` also serves the public `GET /api/resolve/:code`, so keep it outside your auth middleware or skip auth for that path.

## Hooks

All hooks are optional. All except `validateDestination` receive `deps` (`supabase`, `kv`, `shortUrlBase`).

| Hook | Default | Purpose |
| --- | --- | --- |
| `validateDestination({ url })` | allows any http or https address | Throw (for example `new AppError(400, "...")`) to refuse an address, both when a link is created and when its address changes. |
| `beforeCreate({ deps, userId, input })` | does nothing | Throw (for example `LimitReachedError`, `RateLimitError`) to reject link creation. |
| `shouldTrackClick({ deps, userId })` | tracks every click | Return `false` to skip recording a click. |
| `analyticsRetentionDays({ deps, userId })` | `-1` (unlimited) | Number of days of analytics a user can see. |

Bots, link previews, prefetches and `HEAD` requests are redirected but not counted, and `shouldTrackClick` is not called for them.

## Migrations

`migrations/0001_core.sql` creates `urls`, `click_totals`, `url_scans`, their indexes, the `handle_new_url` trigger and the `increment_clicks` function. Row level security is enabled on all three tables without policies, so only the `service_role` key reaches them, and `increment_clicks` is executable by `service_role` only.

`migrations/0002_link_analytics.sql` adds the `get_link_analytics` function. `migrations/0003_link_names_and_referers.sql` widens `short_code` to 64 characters, makes renaming a link carry its clicks over and adds `top_referers` to the analytics.

Apply `0001`, `0002` and `0003` in order. From 0.1.1 the analytics route calls `get_link_analytics`, so it needs `0002_link_analytics.sql`. From 0.2.0 apply `0003_link_names_and_referers.sql` before you upgrade.

Copy each migration from `node_modules/@nazarf/qurl-core/migrations/` into your app's `supabase/migrations/` under your own number. Later core versions add new numbered files; copy the new ones when you upgrade. `urls.user_id` is a plain nullable `UUID` with no foreign key, so it can point at whatever user table your app has.

## KV caching

Redirect targets are cached in KV. KV is eventually consistent, so an edit or a deleted link can take about a minute to reach every location.

## Design

See the [design spec](https://github.com/norens/url-shortener/blob/main/docs/superpowers/specs/2026-12-28-qurl-core-design.md).
