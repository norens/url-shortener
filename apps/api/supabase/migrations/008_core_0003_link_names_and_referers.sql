ALTER TABLE urls ALTER COLUMN short_code TYPE VARCHAR(64);
ALTER TABLE click_totals ALTER COLUMN short_code TYPE VARCHAR(64);
ALTER TABLE url_scans ALTER COLUMN short_code TYPE VARCHAR(64);

ALTER TABLE click_totals DROP CONSTRAINT IF EXISTS click_totals_short_code_fkey;
ALTER TABLE click_totals ADD CONSTRAINT click_totals_short_code_fkey
  FOREIGN KEY (short_code) REFERENCES urls(short_code) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE url_scans DROP CONSTRAINT IF EXISTS url_scans_short_code_fkey;
ALTER TABLE url_scans ADD CONSTRAINT url_scans_short_code_fkey
  FOREIGN KEY (short_code) REFERENCES urls(short_code) ON UPDATE CASCADE ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION get_link_analytics(p_code TEXT, p_since TIMESTAMPTZ, p_hourly BOOLEAN)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH scans AS (
    SELECT id, scanned_at, country, city, device_type, referer FROM url_scans
    WHERE short_code = p_code AND (p_since IS NULL OR scanned_at >= p_since)
  )
  SELECT jsonb_build_object(
    'period_clicks', (SELECT count(*)::int FROM scans),
    'earliest_scan_at', (SELECT min(scanned_at) FROM url_scans WHERE short_code = p_code),
    'buckets', coalesce((
      SELECT jsonb_agg(jsonb_build_object('key', key, 'clicks', clicks) ORDER BY key)
      FROM (
        SELECT to_char(scanned_at AT TIME ZONE 'UTC',
                       CASE WHEN p_hourly THEN 'YYYY-MM-DD"T"HH24' ELSE 'YYYY-MM-DD' END) AS key,
               count(*)::int AS clicks
        FROM scans GROUP BY 1
      ) b
    ), '[]'::jsonb),
    'top_countries', coalesce((
      SELECT jsonb_agg(jsonb_build_object('value', value, 'clicks', clicks) ORDER BY clicks DESC, value)
      FROM (
        SELECT country AS value, count(*)::int AS clicks
        FROM scans WHERE country <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10
      ) t
    ), '[]'::jsonb),
    'top_cities', coalesce((
      SELECT jsonb_agg(jsonb_build_object('value', value, 'clicks', clicks) ORDER BY clicks DESC, value)
      FROM (
        SELECT city AS value, count(*)::int AS clicks
        FROM scans WHERE city <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10
      ) t
    ), '[]'::jsonb),
    'top_referers', coalesce((
      SELECT jsonb_agg(jsonb_build_object('value', value, 'clicks', clicks) ORDER BY clicks DESC, value)
      FROM (
        SELECT coalesce(lower(substring(referer from '^[a-zA-Z][a-zA-Z0-9+.-]*://(?:[^/?#@]*@)?(?:[wW]{3}\.)?([^/:?#\s]+)(?:[/:?#]|$)')), '') AS value,
               count(*)::int AS clicks
        FROM scans GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10
      ) t
    ), '[]'::jsonb),
    'devices', coalesce((
      SELECT jsonb_agg(jsonb_build_object('value', value, 'clicks', clicks) ORDER BY clicks DESC, value)
      FROM (
        SELECT coalesce(device_type, 'unknown') AS value, count(*)::int AS clicks
        FROM scans GROUP BY 1
      ) d
    ), '[]'::jsonb),
    'recent_scans', coalesce((
      SELECT jsonb_agg(to_jsonb(s) ORDER BY s.scanned_at DESC, s.id DESC)
      FROM (
        SELECT * FROM url_scans
        WHERE short_code = p_code AND (p_since IS NULL OR scanned_at >= p_since)
        ORDER BY scanned_at DESC, id DESC
        LIMIT 10
      ) s
    ), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION get_link_analytics(TEXT, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_link_analytics(TEXT, TIMESTAMPTZ, BOOLEAN) TO service_role;
