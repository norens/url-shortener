DROP POLICY IF EXISTS "public read" ON click_totals;
DROP POLICY IF EXISTS "public read" ON url_scans;

ALTER TABLE click_totals ENABLE ROW LEVEL SECURITY;
ALTER TABLE url_scans ENABLE ROW LEVEL SECURITY;

ALTER FUNCTION handle_new_user() SET search_path = public;
ALTER FUNCTION handle_new_url() SET search_path = public;
ALTER FUNCTION increment_clicks(TEXT) SET search_path = public;
ALTER FUNCTION count_user_monthly_clicks(UUID, TIMESTAMPTZ) SET search_path = public;

REVOKE ALL ON FUNCTION handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION handle_new_url() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION increment_clicks(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_clicks(TEXT) TO service_role;

REVOKE ALL ON FUNCTION count_user_monthly_clicks(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION count_user_monthly_clicks(UUID, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION cleanup_expired_analytics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cleanup_expired_analytics() TO service_role;
