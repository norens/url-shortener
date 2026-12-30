---
"@nazarf/qurl-core": patch
---

Add `GET /api/links/:code`. Escape the links search, so commas, quotes, parentheses, `%` and `_` match literally. Aliases that only start with `api` now redirect; `api` and `health` are rejected as aliases.
