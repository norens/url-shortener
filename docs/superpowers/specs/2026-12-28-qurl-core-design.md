# Qurl Core Extraction Design

## Context

Qurl (`apps/api`) is a SaaS URL shortener: redirect engine, link CRUD, click tracking and analytics,
mixed with SaaS concerns (plans, profiles, link/click limits, anonymous links, rate limits).

A second product needs the same engine: a private shortener for HutsHub (team-only, own short
domain, links only to hutshub.com). Instead of forking Qurl, the generic engine becomes a package,
`@nazarf/qurl-core`, that lives in this monorepo (`packages/core`) and is published to npm. Qurl uses it
through the workspace; the HutsHub app (its own repo) installs it from npm and adds its own rules.

**Why a package and not a fork:** a fork drifts. Every core fix has to be merged by hand, and after
a few months the fork stops taking upstream changes. With a versioned package both apps get fixes by
bumping a version.

**Why the monorepo and not a separate core repo:** one developer works on both. A separate repo would
turn every core change Qurl needs into two PRs, a release and a version bump. Publishing from the
monorepo gives HutsHub the same versioned package, while Qurl and the core change together in one
commit. Hono's middleware, Supabase JS and Dub publish their packages from monorepos the same way. A separate repo
only pays off if the core becomes a standalone open-source product with its own issues and
contributors; moving it out later stays possible.

**Scope of this design:** extracting the core, moving Qurl onto it (behavior-preserving), the
release pipeline, and the analytics fix that follows. The HutsHub app and the core additions it
needs are a separate design that comes next; this design only checks on paper that they fit.

## Goals

- `@nazarf/qurl-core` lives in `packages/core` and is published to npm (public, MIT) with semver and a
  changelog.
- Qurl's API runs on `@nazarf/qurl-core` with **no change in behavior**: same routes, same request and
  response shapes, same status codes, same DB schema, same KV keys. This is proved by
  characterization tests written before the move, not assumed.
- Core contains no SaaS logic: no plans, profiles, limits, anonymous links, or rate limiting.
- The core API can take the HutsHub app's needs (0.2.0) without a breaking change.
- Analytics is correct for links with more than 1000 clicks in a period (0.1.1).

## Non-goals

- No behavior changes in 0.1.0. Longer aliases, bot flagging, query-param forwarding, destination
  validation and special redirects go into 0.2.0 with the HutsHub design.
- No QR (branch `feat/qr-studio-week-1` stays parked; QR is built on top of the core later).
- No storage abstraction, no D1, no second database adapter. Whether HutsHub runs on Supabase is
  decided in the HutsHub design.
- No DB table or column renames, no migration of Qurl's live data.
- No multi-domain support (see One-way doors).
- No web (`apps/web`) changes beyond what keeps its type imports working.

## Anti-goals (failure even if it "works")

- Qurl production downtime or any visible change for Qurl users.
- A change to the API contract the web app relies on.
- Qurl SaaS logic leaking into the core (e.g. a `plan` parameter on a core function).
- A core API that needs a breaking change as soon as the HutsHub app is built.

## Constraints

- Runtime: Cloudflare Workers only (KV, `executionCtx.waitUntil`, `cf-*` headers stay as they are).
- Stack stays: Hono 4, Supabase JS 2 (service role), Zod 3, Vitest with
  `@cloudflare/vitest-pool-workers`, Biome, pnpm, Node 20+ locally.
- Hono, Supabase JS and Zod are **peer dependencies** of the core, so the app and the core share one
  copy (Hono context and route types must be identical across the boundary).
- `qurl.nazarf.dev` / `api.qurl.nazarf.dev` are live; each phase ends deployable. Deploys are manual
  (`make deploy-api`) and there is no staging.

## Approaches considered

How the engine is shared:

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Versioned npm package, apps are thin Workers | Fixes reach both apps by version bump; extension points must be designed up front; needs a publish pipeline | **Chosen** |
| B | Git fork for HutsHub | Full freedom, no API design; drifts, merge conflicts grow | Rejected |
| C | GitHub template repo | One-time copy; never receives updates | Rejected |

Where the package lives:

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A1 | `packages/core` in the Qurl monorepo, published from there | Core and Qurl change in one commit; HutsHub still gets a versioned package; core has no separate identity | **Chosen** |
| A2 | Separate repo `norens/qurl-core` | Clear standalone identity; every Qurl-driven core change needs PR + release + bump; extra extraction phases | Rejected for now |

Options for the HutsHub shortener itself (path on hutshub.com, separate domain, Shlink, own service
in the HutsHub monorepo) were weighed earlier; the decision was a separate short domain on
Cloudflare Workers + KV, built on this core.

## Boundary: what goes where

### `@nazarf/qurl-core`

| Area | Contents (from current `apps/api/src`) |
|---|---|
| Redirect | `GET /:code`: KV cache-aside → DB → active/expiry checks → 302; click tracking via `waitUntil` (`routes/redirect.ts`, `resolveLink`) |
| Links | `POST /api/shorten` (authenticated), `GET /api/links`, `PATCH /api/links/:code`, `DELETE /api/links/:code` (deactivate), `GET /api/resolve/:code`; code generation, alias check, ownership check (`link.service.ts`, `codegen.ts`, `validation.ts`) |
| Clicks | Scan insert + `increment_clicks` (`click.service.ts` `trackClick`, `device.ts`) |
| Analytics | `GET /api/analytics/:code`, aggregation helpers (`analytics.service.ts` without plan lookup) |
| Errors | `AppError` hierarchy (including the generic `RateLimitError` / `LimitReachedError` classes) + `errorHandler` (`errors/`, `middleware/error-handler.ts`) |
| Data | Repositories for `urls`, `click_totals`, `url_scans`; KV URL cache (`url:{code}`) |
| Types | `Url`, `ClickTotal`, `UrlScan`, `ShortenRequest`, `UpdateLinkRequest`, `ShortenResponse`, `LinkWithClicks`, `AnalyticsResponse`, `PaginatedResponse`, `AnalyticsPeriod`, `CachedUrl` |
| Constants | `BASE62_ALPHABET`, `SHORT_CODE_LENGTH`, `MAX_ALIAS_LENGTH`, `ALIAS_REGEX`, `CACHE_TTL_SECONDS`, `MAX_COLLISION_RETRIES`, `PERIOD_DAYS` |
| Schema | SQL for `urls`, `click_totals`, `url_scans`, their indexes, `handle_new_url` trigger, `increment_clicks` |

### Qurl (stays in `apps/api`)

- Supabase Auth middleware (sets `userId`).
- `profiles`, plans, `PLAN_LIMITS`, `/api/me`, `user.service.ts`, `profile.repository.ts`.
- Per-user create rate limit (20/h), link-count limit, monthly click limit and its KV decision cache
  (`clicks_check:user:*`), analytics retention by plan.
- Anonymous links (`POST /api/shorten/anonymous`, 7-day expiry, 5/h per IP) and the KV rate limiter.
- `count_user_monthly_clicks`, `cleanup_expired_analytics`, auth/profile triggers and RLS policies
  tied to `auth.uid()`.
- CORS origins, `secureHeaders`, `/health`, `wrangler.toml`.

## Core public API

One factory binds configuration once; routes and services come out bound to it.

```ts
import { createCore } from "@nazarf/qurl-core";

const core = createCore<Env>({
  shortUrlBase: (env) => env.SHORT_URL_BASE,
  deps: (env) => ({
    supabase: createSupabaseClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY),
    kv: env.URL_CACHE,
  }),
  hooks: {
    beforeCreate: async ({ deps, userId, input }) => { /* throw AppError to reject */ },
    shouldTrackClick: async ({ deps, userId }) => true,
    analyticsRetentionDays: async ({ deps, userId }) => -1,
  },
});

app.onError(core.errorHandler);
app.use("/api/shorten", qurlAuth);      // the app owns auth, per route exactly as today;
app.use("/api/links/*", qurlAuth);      // /api/resolve/:code and /api/shorten/anonymous stay public.
app.use("/api/links", qurlAuth);        // Core reads c.get("userId").
app.use("/api/analytics/*", qurlAuth);
app.use("/api/me", qurlAuth);
app.route("/", core.routes.links);
app.route("/", core.routes.analytics);
app.route("/", qurlOnlyRoutes);         // /api/me, /api/shorten/anonymous
app.route("/", core.routes.redirect);   // catch-all, mounted last

await core.services.createLink(deps, { userId: null, long_url, expires_at }); // used by anonymous route
```

Rules:

- **Hooks are the only extension points in 0.1.0**, and each one exists because Qurl needs it today:
  - `beforeCreate`: Qurl's rate limit + link-count limit (moved out of `createLink`). Called for every
    create, including `userId: null`; the hook decides what applies.
  - `shouldTrackClick`: Qurl's monthly click enforcement (current `shouldTrackClick` logic, including
    "track on error"). Default `true`.
  - `analyticsRetentionDays`: Qurl's plan retention, feeding the existing `clampPeriodToPlan`
    (renamed `clampPeriodToRetention` in the core, same logic). Default `-1` (unlimited).
- All hooks and config fields are **optional with defaults equal to today's behavior**, so adding a
  new one later is a minor, non-breaking release.
- `shortUrlBase` replaces the hard-coded `SHORT_URL_BASE` constant (`https://api.qurl.nazarf.dev`);
  Qurl passes the same value, so responses don't change.
- `deps` keeps today's `Deps` shape (`{ supabase, kv }`) and is built once per request, as the routes
  do now.
- The authenticated variable stays named `userId` (no rename churn).
- No hook is added "for later"; see the HutsHub fit check for what comes in 0.2.0.

### Package shape

- Entry points:
  - `@nazarf/qurl-core`: factory, routes, services, errors (Workers code, imports Hono and Supabase).
  - `@nazarf/qurl-core/types`: types and constants only, no runtime imports from Hono or Supabase. Safe for
    the Next.js web app.
- Inside the workspace, Qurl consumes the core's TypeScript source (the same way it consumes
  `@qurl/shared` today, so `dev`, `typecheck` and `test` need no build step). The published package
  ships `dist/` built by `tsc` (ESM + `.d.ts`), e.g. through pnpm `publishConfig`. No bundler; the
  app's wrangler/esbuild bundles it.
- `peerDependencies`: `hono@^4.7`, `@supabase/supabase-js@^2.49`, `zod@^3.24`;
  `dependencies`: `@hono/zod-validator`.
- Ships `migrations/*.sql` in the package (see Schema).
- Consumers outside the monorepo (HutsHub) pin the exact version and take updates through reviewed
  dependency PRs (e.g. Renovate).

### `@qurl/shared` after the move

Keeps `Profile`, `PLAN_LIMITS`, anonymous-link constants. Re-exports `@nazarf/qurl-core/types`, so
`apps/web` imports (`AnalyticsResponse`, `LinkWithClicks`, `PaginatedResponse`, `ShortenRequest`,
`ShortenResponse`, `UrlScan`) keep working unchanged.

## HutsHub fit check (on paper)

Not built here. This is the HutsHub app's expected `createCore` config, to prove 0.1.0 doesn't paint
the core into a corner:

```ts
const core = createCore<HhEnv>({
  shortUrlBase: (env) => env.SHORT_URL_BASE,              // the HutsHub short domain
  deps: (env) => ({ supabase: /* or D1, decided in the HutsHub design */, kv: env.URL_CACHE }),
  hooks: {
    validateDestination: ({ url }) => { /* hutshub.com and subdomains only */ },   // 0.2.0
  },
  redirects: { base: "https://hutshub.com", invalid: "https://hutshub.com" },     // 0.2.0
});
app.use("/api/*", cloudflareAccessOrServiceKey);           // team via Cloudflare Access, backend via API key
```

What the check found:

- **`beforeCreate` does not run on `PATCH /api/links/:code`.** A destination rule hung on it could be
  bypassed by editing an existing link. So 0.2.0 adds `validateDestination`, called on create **and**
  on update of `long_url`. It serves Qurl too: a Google Web Risk (Safe Browsing) check against
  phishing through anonymous links, which otherwise puts the whole Qurl domain at risk of block lists.
- Everything else HutsHub needs is additive: new optional hooks and config with today's behavior as
  the default, plus additive migrations (e.g. a bot flag column). No 0.1.0 signature has to change.
- `user_id` stays `UUID`: Cloudflare Access gives each team member a UUID `sub`, and the backend's API
  key gets a fixed UUID. (Confirm in the HutsHub design, before anyone applies `0001`.)
- Storage for HutsHub is open. If it is Supabase, the Free plan pauses a project after a week of low
  database activity, which would break redirects on cache misses, so HutsHub needs a paid plan or D1.
  Decided in the HutsHub design. If D1 wins, a storage port goes into the core then (a breaking
  change, allowed in 0.x).

## One-way doors

- **Global code uniqueness** (`urls.short_code UNIQUE`) and the **KV key format** (`url:{code}`).
  Multiple domains per deployment (Qurl roadmap phase 3, custom domains) makes the key
  `(domain, code)` and touches the schema, the cache and every route. Not built now. **The core stays
  `0.x` until that decision is made; `1.0.0` comes after it.**
- Everything else in this design can be changed in a later minor release.

## Schema and migrations

- Qurl's live DB already has the core tables (created by its migrations 001–004). Qurl's migrations
  stay untouched; **Qurl does not apply the core baseline**.
- Core ships `migrations/0001_core.sql`: the core tables as Qurl's migrations 001–004 define them
  (nothing from the parked QR branch's `005`), but `urls.user_id` is `UUID NULL` without a foreign
  key to `profiles`, and RLS is enabled with service-role policies only. A new deployment (HutsHub)
  applies it, then its own migrations.
- Future core migrations (`0002_…`) are applied by both apps. An app copies the file from
  `@nazarf/qurl-core/migrations/` into its own `supabase/migrations/` under its own number (inside the
  monorepo Qurl copies it from `packages/core/migrations/`). The core changelog says when a release
  has a migration.
- Every core migration must apply cleanly both to Qurl's existing schema and to a DB built from
  `0001_core.sql`. CI enforces this (see Release).
- Phase 0 takes a schema-only dump of Qurl's production DB and compares it with migrations 001–004.
  The dump is the reference "existing Qurl schema" for CI. If production has drifted (e.g. `005` was
  applied by hand), record it; future core migrations that add columns use `IF NOT EXISTS`.

## Release and CI

- Root CI (push/PR, already running `pnpm -r typecheck`, lint, `pnpm -r test`, build) picks up
  `packages/core` automatically. Added jobs:
  - `publint` and `@arethetypeswrong/cli` on the packed core (broken `exports` or types fail before
    publishing);
  - migrations: start a Postgres service, apply the Qurl reference schema + every core migration, and
    separately `0001_core.sql` + every core migration.
- Releases: Changesets (changelog + version PRs). Publish from GitHub Actions with npm trusted
  publishing (OIDC, provenance on by default). Watch-outs: npm CLI ≥ 11.5.1, Node ≥ 22.14 in the
  publish job, `id-token: write`, and `setup-node`'s `registry-url` must not inject a token that
  overrides OIDC. The very first publish of a new package: either npm staged publishing (now able to
  create new packages) or one manual `npm publish` from the laptop, then configure the trusted
  publisher (`npm trust` on npm ≥ 11.10 or the npm website).
- Only `@nazarf/qurl-core` is published; `apps/*` and `@qurl/shared` stay private.
- Versioning: `0.x` (see One-way doors); breaking changes bump the minor in `0.x`.
- The npm scope `@qurl` is taken by another product, so the package is `@nazarf/qurl-core`.

## Deploy and observability

- Qurl deploys of this work go through gradual deployments: `wrangler versions upload`, smoke-test
  that version through a version override, then `wrangler versions deploy` at 10% → 100%. Rollback =
  the previous version back to 100%. Secrets can't be changed during a split, so no secret changes in
  the same deploy.
- Turn on Workers Logs (`observability.enabled = true` in `wrangler.toml`) and log failed click
  writes in the core (today a failed `waitUntil` write disappears silently). Logging only; responses
  don't change.
- KV is eventually consistent: after a destination edit, some locations can serve the old target for
  up to about a minute. Documented in the core README.

## Phases

Each phase ends with Qurl deployable and green.

0. **Baseline.**
   - `pnpm install`, run `typecheck`, `lint`, `test`, `build` on `main`; record results (anything
     already red is noted, not fixed here).
   - Write characterization tests: for every route (redirect, shorten, anonymous shorten, resolve,
     links list/patch/delete, analytics, me), status code and response shape against a faked
     Supabase/KV. They must pass on `main` before the move and, unchanged, after it.
   - Take the production schema dump and read the project's "Max rows" API setting (it decides how
     wrong analytics is today).
1. **Carve `packages/core`** (`workspace:*`). Move code per the boundary table, add `createCore` and
   hooks, move Qurl's SaaS logic into hooks and Qurl-only routes. Move the core tests (link service,
   redirect, validation, errors, analytics helpers) into the package. Qurl keeps anonymous-shorten
   and rate-limit tests, and gains tests that its hooks are wired: link limit → 429
   `LimitReachedError`, analytics period clamped by plan, click not tracked over the monthly limit.
   Turn on Workers Logs. Deploy Qurl through a gradual deployment.
2. **Release pipeline.** Changesets, publish workflow, `publint`/`attw` job, migrations CI job;
   publish `0.1.0`.
3. **0.1.1: analytics in SQL.** Replace "load every scan of the period and count in the Worker" with
   an RPC that groups in Postgres (per day/hour, country, city, device, recent N) and returns the
   same `AnalyticsResponse`. This fixes the silent 1000-row cap. It ships as core migration `0002`,
   applied to Qurl, plus tests with more than 1000 scans. Publish `0.1.1`, deploy Qurl.

## Verification

- Characterization tests pass unchanged after phase 1. Existing API tests pass with unchanged
  assertions (only setup and imports change). Any assertion change needs a written reason.
- Core source has no plan, profile, anonymous-link or rate-limit **logic** (checked in review).
- Web: `typecheck` and `build` pass with no source changes.
- After each deploy, on the version override first and again at 100%: create a link (alias +
  random), redirect (302, click counted), edit the destination (cache invalidated), deactivate (410),
  open the analytics page, create an anonymous link, call `/api/me`.
- After 0.1.1: analytics numbers for a link with more than 1000 scans match a direct SQL count.

## Roadmap after this design (0.2.0+, with the HutsHub design)

Taken from competitors, ranked by value for HutsHub:

1. `validateDestination` on create and update (HutsHub allowlist; Qurl Web Risk check).
2. Special redirects, per domain, like Shlink: the bare domain, an unknown code and a regular 404 go
   to configured URLs instead of JSON. For HutsHub a dead or expired link must land on hutshub.com.
3. A bot flag stored on every click (Dub keeps a `bot` column, Shlink `potentialBot`), with analytics
   filtering bots out, instead of dropping or counting them. Link-preview fetchers (Telegram, Viber,
   Facebook) are the main case.
4. Query-param forwarding from the short URL (Shlink forwards by default and allows turning it off
   per link). Default stays "off" for Qurl compatibility unless the 0.2.0 design decides otherwise.
5. Longer aliases (`MAX_ALIAS_LENGTH` 7 and `VARCHAR(10)` are too short for slugs like
   `zyma-bukovel`); widening the columns is an additive migration.
6. Device rules (Shlink 4.x: iOS / Android / desktop, language, query param, country): one "get the
   app" link that goes to the right store.
7. Campaign tags and a UTM builder (Dub), on the HutsHub admin side.

Not taken: conversion tracking (GA4 already attributes via UTM), A/B tests, link-in-bio, AI slugs.

Known scaling seam, not acted on now: each redirect writes two rows/calls to Supabase. If click
volume grows, the write path moves to Cloudflare Queues (batch inserts) or Workers Analytics Engine
(Sink uses it; Dub moved analytics to ClickHouse via Tinybird after Redis was too slow). `trackClick`
stays the single place that writes clicks, so the change is local.

## Pre-existing issues found while reading (backlog)

- `listPaginated` interpolates `search` into a PostgREST `or()` filter: characters like `,` or `)`
  change the filter (results stay scoped to the user by the separate `eq`).
- `per_page` has no upper bound.
- `parseDeviceType` returns `unknown` for bots (not `bot` as `DATABASE.md` says), and only after the
  mobile check, so mobile crawlers count as `mobile` (addressed by roadmap item 3).
- `ARCHITECTURE.md` says the KV key is `redirect:{code}`; the code uses `url:{code}`.
- Qurl: anonymous links accept any destination (addressed by roadmap item 1).

## Left to the builder

- File layout inside `packages/core`, naming of internal modules.
- Exact hook context types, as long as they carry what Qurl's current logic reads.
- Test harness details for a library package under `vitest-pool-workers`, and the fake used by the
  characterization tests.
- Whether `createCore` returns one Hono sub-app per area (as above) or one combined sub-app, as long
  as Qurl can mount its own routes before the redirect catch-all.
- The exact `publishConfig` mechanics for "source in the workspace, `dist` on npm", as long as
  `publint`/`attw` pass on the packed tarball.
