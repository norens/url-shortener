---
"@nazarf/qurl-core": patch
---

The baseline migration pins `search_path` on its SECURITY DEFINER functions and revokes the trigger function from public roles; apply it as shipped in 0.1.1 or later.
