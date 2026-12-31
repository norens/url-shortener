# @nazarf/qurl-core

## 0.3.1
### Patch Changes

- c800e2d: Redirect to a normalized address, so saved links that mix raw non-Latin letters with percent-encoding are not encoded twice. A failed database read now answers 500 instead of claiming that the link is missing.

## 0.3.0
### Minor Changes

- 304f9fc: Add the `validateDestination` hook, called when a link is created or its address changes, and the `forwardQuery` option, which passes query parameters of the short link on to the target. Both are optional; without them nothing changes. No migration.

## 0.2.0
### Minor Changes

- 9432586: Apply migration `0003_link_names_and_referers.sql` before upgrading.
  
  - Names can be up to 50 characters, and `PATCH /api/links/:code` renames a link through `alias`.
  - Link analytics return `top_referers`.
  - Bots, link previews, prefetches and `HEAD` requests are redirected but not counted. `isBot` is exported.
  - With the optional `previewUrl`, `code+` redirects to your preview page.
  - `LinkWithClicks.short_url` and `AnalyticsResponse.top_referers` are new required fields.

### Patch Changes

- 33ba752: Add `GET /api/links/:code`. Escape the links search, so commas, quotes, parentheses, `%` and `_` match literally. Aliases that only start with `api` now redirect; `api` and `health` are rejected as aliases.

## 0.1.1
### Patch Changes

- 1f4e1f4: Aggregate link analytics in SQL through the new `get_link_analytics` function, so links with more than 1000 scans in a period get exact counts, and read the links list click total from both embed shapes. This release ships migration `0002_link_analytics.sql`, which apps must apply before deploying.
- 739c4bd: The baseline migration pins `search_path` on its SECURITY DEFINER functions and revokes the trigger function from public roles; apply it as shipped in 0.1.1 or later.

## 0.1.0

### Minor Changes

- Initial release: redirect, links, clicks and analytics engine extracted from Qurl
