# Qurl Core Extraction Design

## Context

Qurl (`apps/api`) is a SaaS URL shortener: redirect engine, link CRUD, click tracking and analytics,
mixed with SaaS concerns (plans, profiles, link/click limits, anonymous links, rate limits).

A second product needs the same engine: a private shortener for HutsHub (team-only, own short
domain, links only to hutshub.com). Instead of forking Qurl, the generic engine becomes its own
package, `@qurl/core`, in its own repository. Qurl and the HutsHub app become thin Workers apps
that depend on it and add their own rules.

**Why a package and not a fork:** a fork drifts. Every core fix has to be merged by hand, and after
a few months the fork stops taking upstream changes. With a versioned package both apps get fixes by
bumping a version.

**Scope of this design:** extracting the core and moving Qurl onto it (behavior-preserving).
The HutsHub app and core improvements it needs are a separate design that comes next.

## Goals

- `@qurl/core` exists as its own repo (`norens/qurl-core`, MIT, public), published to npm with
  semver and a changelog.
- Qurl's API runs on `@qurl/core` with **no change in behavior**: same routes, same request and
  response shapes, same status codes, same DB schema, same KV keys.
- Core contains no SaaS concepts: no plans, profiles, limits, anonymous links, or rate limits.
- The core repo's history starts at the carve (phase 1) and is extracted with `git filter-repo`, not
  copy-pasted. Older history stays in the Qurl repo; the core README links to it. Reason: the files
  that split between core and Qurl would drag Qurl's SaaS code into the core's history, and the
  `--path-rename` bookkeeping isn't worth it.

## Non-goals

- No behavior changes in 0.1.0 (longer aliases, bot filtering, query-param forwarding, destination
  allowlist): they go into 0.2.0 with the HutsHub design.
- No QR (branch `feat/qr-studio-week-1` stays parked; QR is built on top of the core later).
- No storage abstraction, no D1, no second database adapter.
- No DB table or column renames, no migration of Qurl's live data.
- No web (`apps/web`) changes beyond what keeps its type imports working.

## Anti-goals (failure even if it "works")

- Qurl production downtime or any visible change for Qurl users.
- A change to the API contract the web app relies on.
- Qurl SaaS concepts leaking into the core (e.g. a `plan` parameter on a core function).
- A core API so generic that adding the HutsHub app needs a breaking change anyway.

## Constraints

- Runtime: Cloudflare Workers only (KV, `executionCtx.waitUntil`, `cf-*` headers stay as they are).
- Stack stays: Hono 4, Supabase JS 2 (service role), Zod 3, Vitest with
  `@cloudflare/vitest-pool-workers`, Biome, pnpm, Node 20+ locally.
- Hono, Supabase JS and Zod are **peer dependencies** of the core, so the app and the core share one
  copy (Hono context and route types must be identical across the boundary).
- `qurl.nazarf.dev` / `api.qurl.nazarf.dev` are live; each phase ends deployable.

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Versioned npm package `@qurl/core`, apps are thin Workers | Fixes reach both apps by version bump; extension points must be designed up front; needs a publish pipeline | **Chosen** |
| B | Git fork of a core repo for HutsHub | Full freedom, no API design; drifts, merge conflicts grow | Rejected |
| C | GitHub template repo | One-time copy; never receives updates | Rejected |

Options for the HutsHub shortener itself (path on hutshub.com, separate domain, Shlink, own service
in the HutsHub monorepo) were weighed earlier; the decision was a separate short domain on
Cloudflare Workers + KV, built on this core.

## Boundary: what goes where

### `@qurl/core`

| Area | Contents (from current `apps/api/src`) |
|---|---|
| Redirect | `GET /:code`: KV cache-aside → DB → active/expiry checks → 302; click tracking via `waitUntil` (`routes/redirect.ts`, `resolveLink`) |
| Links | `POST /api/shorten` (authenticated), `GET /api/links`, `PATCH /api/links/:code`, `DELETE /api/links/:code` (deactivate), `GET /api/resolve/:code`; code generation, alias check, ownership check (`link.service.ts`, `codegen.ts`, `validation.ts`) |
| Clicks | Scan insert + `increment_clicks` (`click.service.ts` `trackClick`, `device.ts`) |
| Analytics | `GET /api/analytics/:code`, aggregation helpers (`analytics.service.ts` without plan lookup) |
| Errors | `AppError` hierarchy + `errorHandler` (`errors/`, `middleware/error-handler.ts`) |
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
import { createCore } from "@qurl/core";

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
- `shortUrlBase` replaces the hard-coded `SHORT_URL_BASE` constant (`https://api.qurl.nazarf.dev`);
  Qurl passes the same value, so responses don't change.
- `deps` keeps today's `Deps` shape (`{ supabase, kv }`) and is built once per request, as the routes
  do now.
- The authenticated variable stays named `userId` (no rename churn).
- No hook is added "for later". `validateDestination`, alias length and bot handling come with the
  HutsHub design, as minor-version additions with defaults equal to current behavior.

### Package shape

- Entry points:
  - `@qurl/core`: factory, routes, services, errors (Workers code, imports Hono and Supabase).
  - `@qurl/core/types`: types and constants only, no runtime imports from Hono or Supabase. Safe for
    the Next.js web app.
- Build: `tsc` to `dist/` (ESM + `.d.ts`). No bundler; the app's wrangler/esbuild bundles it.
- `peerDependencies`: `hono@^4.7`, `@supabase/supabase-js@^2.49`, `zod@^3.24`;
  `dependencies`: `@hono/zod-validator`.
- Ships `migrations/*.sql` in the package (see Schema).

### `@qurl/shared` after the move

Keeps `Profile`, `PLAN_LIMITS`, anonymous-link constants. Re-exports `@qurl/core/types`, so
`apps/web` imports (`AnalyticsResponse`, `LinkWithClicks`, `PaginatedResponse`, `ShortenRequest`,
`ShortenResponse`, `UrlScan`) keep working unchanged.

## Schema and migrations

- Qurl's live DB already has the core tables (created by its migrations 001–004). Qurl's migrations
  stay untouched; **Qurl does not apply the core baseline**.
- Core ships `migrations/0001_core.sql`: the core tables as Qurl's migrations 001–004 define them
  (nothing from the parked QR branch's `005`), but `urls.user_id` is `UUID NULL` without a foreign
  key to `profiles`, and RLS is enabled with service-role policies only. A new deployment (HutsHub)
  applies it, then its own migrations.
- `user_id` stays `UUID`, so the core has one type in every deployment. HutsHub maps its callers to
  UUIDs: Cloudflare Access gives a UUID `sub` per team member, and the HutsHub backend's API key gets
  a fixed UUID. (Confirm in the HutsHub design, before anyone applies `0001`.)
- Phase 0 takes a schema-only dump of Qurl's production DB and compares it with migrations 001–004.
  The dump is the reference "existing Qurl schema" that future core migrations are tested against.
  If production has drifted (e.g. `005` was applied by hand), record it; future core migrations that
  add columns use `IF NOT EXISTS`.
- Future core migrations (`0002_…`) are applied by both apps. An app copies the file from
  `node_modules/@qurl/core/migrations/` into its own `supabase/migrations/` under its own number. The
  core changelog says when a release has a migration.
- Every core migration must apply cleanly both to Qurl's existing schema and to a DB built from
  `0001_core.sql`.

## Repository and release

- Repo `norens/qurl-core`, MIT, same tooling as Qurl (pnpm, Biome, TypeScript strict, Vitest pool
  workers with a test-only `wrangler.toml` that declares a KV binding).
- CI on push/PR: typecheck, lint, test, build.
- Releases: Changesets (changelog + version PRs). Publish from GitHub Actions with npm trusted
  publishing (OIDC, provenance on by default). Watch-outs: npm CLI ≥ 11.5.1, Node ≥ 22.14 in the
  publish job, `id-token: write`, and `setup-node`'s `registry-url` must not inject a token that
  overrides OIDC. The very first publish of a new package: either npm staged publishing (now able to
  create new packages) or one manual `npm publish` from the laptop, then configure the trusted
  publisher (`npm trust` on npm ≥ 11.10 or the npm website).
- Versioning: `0.x` while the API settles; breaking changes bump the minor in `0.x`, then semver
  proper from `1.0.0`.
- If the npm scope `@qurl` is taken, use `@norens/qurl-core` (same code, different name).

## Phases

Each phase ends with Qurl deployable and green.

0. **Baseline.** `pnpm install`, run `typecheck`, `lint`, `test`, `build` on `main`; record results.
   Anything already red is noted, not fixed here. Take the production schema dump (see Schema).
1. **Carve `packages/core` inside the Qurl monorepo** (`workspace:*`). Move code per the boundary
   table, add `createCore` and hooks, move Qurl's SaaS logic into hooks and Qurl-only routes. Move the
   core tests (link service, redirect, validation, errors, analytics helpers) into the package; Qurl
   keeps anonymous-shorten and rate-limit tests and gains tests that its hooks are wired (link limit
   → 429 `LimitReachedError`, analytics period clamped by plan, click not tracked over the monthly
   limit). Deploy Qurl; smoke-test.
2. **Extract to `norens/qurl-core`** (`git filter-repo --subdirectory-filter packages/core` on a
   fresh clone: history from the carve onward), add CI, Changesets, publish workflow; publish `0.1.0`.
3. **Switch Qurl to the npm package** (`@qurl/core@^0.1.0`), delete `packages/core` from the Qurl
   repo, deploy, smoke-test.

Phase 1 is the real work and the real test of the boundary; phases 2–3 are mechanical.

## Verification

- Existing API tests pass with unchanged assertions (only setup/imports change). Any assertion change
  needs a written reason.
- Core source has no plan, profile, anonymous-link or rate-limit **logic** (checked in review; the
  generic `RateLimitError` / `LimitReachedError` classes may live in the core's error module, since the
  core error handler sets `Retry-After`).
- Web: `typecheck` and `build` pass with no source changes.
- Smoke test on the deployed Qurl after phases 1 and 3 (deploys are manual, `make deploy-api`, and
  there is no staging, so this runs on production): create link (alias + random), redirect (302,
  click counted), edit destination (cache invalidated), deactivate (410), analytics page, anonymous
  link, `/api/me`.

## Pre-existing issues found while reading (out of scope, for the backlog)

- `listPaginated` interpolates `search` into a PostgREST `or()` filter: characters like `,` or `)`
  change the filter (results stay scoped to the user by the separate `eq`).
- `per_page` has no upper bound.
- Analytics loads every scan of the period into memory (`all` grows without limit).
- `parseDeviceType` returns `unknown` for bots (not `bot` as `DATABASE.md` says), and only after the
  mobile check, so mobile crawlers count as `mobile`; link-preview bots count as clicks.
- `ARCHITECTURE.md` says the KV key is `redirect:{code}`; the code uses `url:{code}`.

## Left to the builder

- File layout inside `packages/core`, naming of internal modules.
- Exact hook context types, as long as they carry what Qurl's current logic reads.
- Test harness details for a library package under `vitest-pool-workers`.
- Whether `createCore` returns one Hono sub-app per area (as above) or one combined sub-app, as long
  as Qurl can mount its own routes before the redirect catch-all.
