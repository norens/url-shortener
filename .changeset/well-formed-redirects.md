---
"@nazarf/qurl-core": patch
---

Redirect to a normalized address, so saved links that mix raw non-Latin letters with percent-encoding are not encoded twice. A failed database read now answers 500 instead of claiming that the link is missing.
