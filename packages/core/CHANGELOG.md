# @nazarf/qurl-core

## 0.1.1
### Patch Changes

- 1f4e1f4: Aggregate link analytics in SQL through the new `get_link_analytics` function, so links with more than 1000 scans in a period get exact counts, and read the links list click total from both embed shapes. This release ships migration `0002_link_analytics.sql`, which apps must apply before deploying.
- 739c4bd: The baseline migration pins `search_path` on its SECURITY DEFINER functions and revokes the trigger function from public roles; apply it as shipped in 0.1.1 or later.

## 0.1.0

### Minor Changes

- Initial release: redirect, links, clicks and analytics engine extracted from Qurl
