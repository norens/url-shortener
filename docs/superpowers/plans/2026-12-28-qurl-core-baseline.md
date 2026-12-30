# Baseline for the core extraction (2026-12-28)

Branch `refactor/qurl-core` from `main` at bfa36ff, pnpm 10.33.0, Node from `.nvmrc`.

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | OK (pnpm warns that build scripts were not approved; tests unaffected) |
| `pnpm -r typecheck` | PASS (shared, api, web) |
| `pnpm run lint` | PASS (96 files) |
| `pnpm -r test` | PASS (api 7 files / 53 tests, web) |
| `pnpm run build` | PASS with the CI placeholder Supabase env; without it `/signup` prerender fails |

## Production checks (owner)

- Anon access to `url_scans` / `click_totals`: pending
- "Max rows" API setting: pending
- Links-list click totals (embed shape): pending
- Schema dump `apps/api/supabase/schema/prod-reference.sql`: pending
