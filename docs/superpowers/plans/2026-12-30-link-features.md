# Link features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close direct database writes, then add long and changeable names, bot-free counts, sources, a preview address and a short link host.

**Architecture:** Generic link behaviour goes into `packages/core` (published as `@nazarf/qurl-core`). Qurl's own hosts, variables and table privileges go into `apps/api`. The web app is untouched here; every API change is additive.

**Tech Stack:** Hono on Cloudflare Workers, Supabase Postgres, zod, vitest with the Workers pool, Changesets.

**Spec:** `docs/superpowers/specs/2026-12-30-web-redesign-design.md`

## Global Constraints

- Names: at most 50 characters, `^[a-zA-Z0-9_-]+$`; `api` and `health` reserved. `short_code` columns are `VARCHAR(64)`.
- Link host `https://q.nazarf.dev`, site `https://qurl.nazarf.dev`. Links on `api.qurl.nazarf.dev` keep working.
- Core migrations must be safe to run twice: CI applies the `apps/api` copies and then the core files on the same database.
- No code comments. One-line English commit messages, signed, without co-author lines. Branch and PR, never `main`.
- Production migrations, deploys, merges and releases only on the owner's explicit yes.

## Review Focus

1. Renaming to a name that is taken returns 409 and changes nothing (Task 3).
2. A phone whose user agent contains "CUBOT" is a person and is counted (Task 4).
3. A `HEAD` request redirects but is not counted (Task 4).
4. A referrer such as `https://user@WWW.Example.com:8443/x?y` becomes `example.com`; a malformed one counts as direct (Tasks 2 and 5).
5. `/cv+` never counts a click, and answers 404 when the host app sets no preview address (Task 6).

---

### Task 1: Revoke direct table writes

**Files:**
- Create: `apps/api/supabase/migrations/007_revoke_direct_writes.sql`
- Create: `apps/api/supabase/test/007_revoke_direct_writes.test.sql`
- Modify: `.github/workflows/ci.yml` (job `migrations`, the "Qurl production schema" step runs `apps/api/supabase/test/*.test.sql` last)

**Interfaces:** Consumes nothing. Produces: `anon` and `authenticated` hold no `INSERT`, `UPDATE`, `DELETE` or `TRUNCATE` on `public.urls` and `public.profiles`. `SELECT` stays.

- [ ] **Step 1: Write the failing SQL test.** One `DO` block looping over both roles, both tables and the four privileges:

```sql
IF has_table_privilege(r, t, p) THEN
  RAISE EXCEPTION '% still has % on %', r, p, t;
END IF;
```

`packages/core/test/sql/roles-stub.sql` already grants these privileges by default, as Supabase does, so the test only asserts.

- [ ] **Step 2: Run it before the migration exists.** Expected: FAIL, `anon still has INSERT on public.urls`.
- [ ] **Step 3: Write the migration.** One `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON <table> FROM anon, authenticated;` per table, and drop the now unused policies: `"Users can update own profile"` on `profiles`; `"Users can insert own urls"`, `"Users can update own urls"`, `"Users can delete own urls"` on `urls` (`DROP POLICY IF EXISTS`).
- [ ] **Step 4: Run the CI steps against a local Postgres 15 container.** Expected: every file applies and the test passes.
- [ ] **Step 5: Commit** `Revoke direct writes to urls and profiles from public roles`. This task ships as its own PR before the rest.

### Task 2: Core migration 0003

**Files:**
- Create: `packages/core/migrations/0003_link_names_and_referers.sql`
- Create: `apps/api/supabase/migrations/008_core_0003_link_names_and_referers.sql` (identical content)
- Test: `packages/core/test/sql/0003_link_names_and_referers.test.sql`

**Interfaces:** Produces: `short_code VARCHAR(64)` in `urls`, `click_totals`, `url_scans`; both foreign keys `ON UPDATE CASCADE ON DELETE CASCADE` under their current names `click_totals_short_code_fkey` and `url_scans_short_code_fkey`; `get_link_analytics` returns an extra key `top_referers: {value: string, clicks: int}[]`, where `''` means direct.

- [ ] **Step 1: Write the failing test.** Insert a link with a 50-character code, five scans with these referrers, then assert:

```sql
-- referers: 'https://www.linkedin.com/feed', 'https://LinkedIn.com/in/x',
--           'https://user@WWW.Example.com:8443/x?y', 'not a url', NULL
r := get_link_analytics(code, NULL, false);
IF r->'top_referers' <> '[{"value": "", "clicks": 2}, {"value": "linkedin.com", "clicks": 2}, {"value": "example.com", "clicks": 1}]'::jsonb THEN
  RAISE EXCEPTION 'top_referers: %', r->'top_referers';
END IF;
UPDATE urls SET short_code = 'renamed' WHERE short_code = code;
IF (SELECT count(*) FROM url_scans WHERE short_code = 'renamed') <> 5
   OR NOT EXISTS (SELECT 1 FROM click_totals WHERE short_code = 'renamed') THEN
  RAISE EXCEPTION 'rename did not cascade';
END IF;
```

Delete the rows at the end, as the 0002 test does.

- [ ] **Step 2: Run it.** Expected: FAIL, value too long for `character varying(10)`.
- [ ] **Step 3: Write the migration.** Three `ALTER COLUMN short_code TYPE VARCHAR(64)`; `DROP CONSTRAINT IF EXISTS` and `ADD CONSTRAINT` for the two keys; `CREATE OR REPLACE` of the 0002 function with `referer` added to the `scans` CTE and the new key, ordered by `clicks DESC, value`, limit 10; the same `REVOKE` and `GRANT` lines as 0002. Host expression:

```sql
coalesce(lower(substring(referer from '^[a-zA-Z][a-zA-Z0-9+.-]*://(?:[^/?#@]*@)?(?:[wW]{3}\.)?([^/:?#]+)')), '')
```

- [ ] **Step 4: Run both CI database flows locally**, including applying 0003 twice. Expected: pass.
- [ ] **Step 5: Commit** `Add core migration for longer codes, renaming and referrers`.

### Task 3: Longer names and renaming

**Files:**
- Modify: `packages/core/src/types/constants.ts`, `types/models.ts`, `lib/validation.ts`, `services/link.service.ts`
- Test: `packages/core/src/__tests__/validation.test.ts`, `apps/api/src/__tests__/characterization.auth.test.ts`
- Modify: `apps/api/src/__tests__/support/fake-supabase.ts` (an update of `urls.short_code` also updates `click_totals` and `url_scans`)

**Interfaces:**
- Produces: `MAX_ALIAS_LENGTH = 50`; `updateLinkSchema` accepts `alias?: string` with the same rules as `shortenSchema`; `UpdateLinkRequest.alias?: string`; `PATCH /api/links/:code` with `alias` returns the row with the new `short_code`; `LinkWithClicks.short_url: string`.

- [ ] **Step 1: Write failing tests.** Validation: 50 characters pass, 51 fail, `health` fails in both schemas. API:

```ts
it("renames a link and keeps its clicks")        // PATCH {alias:"my-resume"} → 200, short_code "my-resume";
                                                 // GET /api/links/my-resume total_clicks unchanged; GET /old → 404; GET /my-resume → 302
it("rejects a taken name and changes nothing")   // 409 {error:"This alias is already taken"}; both links still resolve
it("accepts the current name unchanged")         // 200, no conflict
it("does not rename another user's link")        // 403
```

- [ ] **Step 2: Run** `pnpm --filter @nazarf/qurl-core test` and `pnpm --filter api test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Share one alias schema between both request schemas. `updateLink` maps `alias` to `short_code`, checks `codeExists` when it differs from `code`, treats Postgres error `23505` as the same `ConflictError`, and clears the cache for both the old and new code.
- [ ] **Step 4: Run both suites.** Expected: pass. Update the old 7-character test to the new limit.
- [ ] **Step 5: Commit** `Allow names up to 50 characters and renaming links`.

### Task 4: Do not count bots

**Files:**
- Create: `packages/core/src/lib/bot.ts`
- Modify: `packages/core/src/routes/redirect.ts`, `packages/core/src/index.ts` (export)
- Test: `packages/core/src/__tests__/bot.test.ts`, `apps/api/src/__tests__/characterization.public.test.ts`

**Interfaces:** Produces `isBot(userAgent: string | null): boolean`.

- [ ] **Step 1: Write failing tests.**

```ts
it.each([
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "TelegramBot (like TwitterBot)",
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  "facebookexternalhit/1.1",
  "WhatsApp/2.23.20.0",
  "LinkedInBot/1.0",
  "SkypeUriPreview Preview/0.5",
])("treats %s as a bot", (ua) => expect(isBot(ua)).toBe(true));
it.each([
  null,
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36",
])("treats %s as a person", (ua) => expect(isBot(ua)).toBe(false));
```

API: a bot GET, a `HEAD` and a GET with `Sec-Purpose: prefetch` each return 302 and leave `click_totals` and `url_scans` unchanged; a normal GET adds one.

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with `/(?<!cu)bot\b|crawl|spider|facebookexternalhit|^whatsapp\/|preview/i`. The route skips `trackClickIfAllowed` when `c.req.method === "HEAD"`, `sec-purpose` contains `prefetch`, or `isBot` is true.
- [ ] **Step 4: Run both suites.** Expected: pass.
- [ ] **Step 5: Commit** `Leave bots, previews and prefetches out of click counts`.

### Task 5: Sources in analytics

**Files:**
- Modify: `packages/core/src/repositories/scan.repository.ts`, `services/analytics.service.ts`, `types/models.ts`
- Test: `packages/core/src/__tests__/analytics.service.test.ts`; `apps/api/src/__tests__/characterization.auth.test.ts` (its exact key list gains `top_referers`); the `get_link_analytics` stand-in in `apps/api/src/__tests__/support/fake-supabase.ts`

**Interfaces:** Consumes `top_referers` from Task 2. Produces `AnalyticsResponse.top_referers: { referer: string | null; clicks: number }[]`, `null` meaning direct.

- [ ] **Step 1: Write a failing test:** database value `[{value:"",clicks:2},{value:"t.me",clicks:1}]` becomes `[{referer:null,clicks:2},{referer:"t.me",clicks:1}]`; a missing key becomes `[]`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the mapping in `getAnalytics`.
- [ ] **Step 4: Run both suites.** Expected: pass.
- [ ] **Step 5: Commit** `Return click sources in link analytics`.

### Task 6: Preview address

**Files:**
- Modify: `packages/core/src/create-core.ts`, `routes/redirect.ts`
- Test: `packages/core/src/__tests__/create-core.test.ts`

**Interfaces:** Produces `CoreConfig<E>.previewUrl?: (env: E, code: string) => string`.

- [ ] **Step 1: Write failing tests:** with `previewUrl: (_, code) => \`https://site.example/p/${code}\``, `GET /cv+` returns 302 to `https://site.example/p/cv` without touching the database; without it, `GET /cv+` returns 404; `GET /api+` returns 404.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** in the redirect route, before the link lookup. A code that ends in `+` never reaches `resolveLink`. The part before `+` must match `ALIAS_REGEX`, otherwise 404.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit** `Redirect code+ to a preview page`.

### Task 7: Link host and release notes

**Files:**
- Modify: `apps/api/wrangler.toml`, `apps/api/src/{types,core,index}.ts`, `apps/api/src/hooks.ts`, `packages/shared/constants.ts` (remove `SHORT_URL_BASE`), `docs/deploy.md`, `docs/setup.md`, `docs/DATABASE.md`, `README.md`, `packages/core/README.md`
- Create: `.changeset/link-names-bots-sources.md` (minor)
- Test: `apps/api/src/__tests__/characterization.public.test.ts`, `characterization.auth.test.ts` (the limit message), `apps/api/vitest.config.mts`

**Interfaces:** Consumes `previewUrl` from Task 6. Produces variables `SHORT_URL_BASE` and `WEB_URL` in `Env`; `POST /api/shorten` returns `https://q.nazarf.dev/<code>`; `GET /` returns 302 to `WEB_URL`.

- [ ] **Step 1: Write failing tests:** the created `short_url` starts with `https://q.nazarf.dev/`; `GET /` redirects to `https://qurl.nazarf.dev`; `GET /cv+` redirects to `https://qurl.nazarf.dev/p/cv`.
- [ ] **Step 2: Run** `pnpm --filter api test`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `wrangler.toml` add both variables to `[vars]` and `[env.dev.vars]` (dev: `http://localhost:8787`, `http://localhost:3000`) and a second `[[routes]]` with `pattern = "q.nazarf.dev"`, `custom_domain = true`. Document `.dev.vars` overrides in `docs/setup.md`, since `pnpm dev` runs the top-level environment. The test pool reads `.dev.vars` too, so pin both variables to the production values in `vitest.config.mts` (`miniflare.bindings`). Change the limit message in `hooks.ts` to `You have reached the limit of ${profile.links_limit} links.` In the core README, note that hosts must apply migration 0003 before upgrading.
- [ ] **Step 4: Run** `pnpm run typecheck && pnpm run lint && pnpm run test && pnpm run build`. Expected: all pass.
- [ ] **Step 5: Commit** `Serve short links from q.nazarf.dev`, open the PR.

## Release, each step on the owner's yes

1. Apply 007 to production. Check that sign-in, the links list and creating a link still work, and that `has_table_privilege` is false for both roles.
2. Confirm both foreign keys still have the names in Task 2 (they did on 2026-12-30), then apply 008. Check column lengths, both foreign keys and `get_link_analytics` on one real code.
3. Merge the PR. Upload the worker version at 0% and smoke-test it with the version override header.
4. Run `wrangler triggers deploy` to add `q.nazarf.dev`: a version upload does not add domains. Check `https://q.nazarf.dev/health` before new links use the host.
5. Move traffic to 100%. Create a link, open it on both hosts, delete nothing. Roll back by returning traffic to the previous version; migrations stay, as the old code works with them. Once the new web app is live, roll it back too: the old API silently ignores a rename.
6. Merge "Version Packages" to publish core 0.2.0. PR #5 already waits with 0.1.2; these changes join it if it is still open.
