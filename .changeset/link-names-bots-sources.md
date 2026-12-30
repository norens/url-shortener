---
"@nazarf/qurl-core": minor
---

Apply migration `0003_link_names_and_referers.sql` before upgrading.

- Names can be up to 50 characters, and `PATCH /api/links/:code` renames a link through `alias`.
- Link analytics return `top_referers`.
- Bots, link previews, prefetches and `HEAD` requests are redirected but not counted. `isBot` is exported.
- With the optional `previewUrl`, `code+` redirects to your preview page.
- `LinkWithClicks.short_url` and `AnalyticsResponse.top_referers` are new required fields.
