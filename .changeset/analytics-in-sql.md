---
"@nazarf/qurl-core": patch
---

Aggregate link analytics in SQL through the new `get_link_analytics` function, so links with more than 1000 scans in a period get exact counts, and read the links list click total from both embed shapes. This release ships migration `0002_link_analytics.sql`, which apps must apply before deploying.
