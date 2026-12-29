SET timezone = 'Pacific/Kiritimati';

DO $$
DECLARE
  r JSONB;
BEGIN
  INSERT INTO urls (short_code, long_url) VALUES ('t11sql', 'https://example.com/t11');

  INSERT INTO url_scans (short_code, scanned_at, country, city, device_type)
  SELECT 't11sql',
         timestamptz '2026-03-01 00:00:00+00' + i * interval '2 minutes',
         (ARRAY['UA', 'UA', 'UA', 'PL', 'PL', 'DE'])[i % 6 + 1],
         (ARRAY['Kyiv', 'Kyiv', 'Kyiv', 'Warsaw', 'Warsaw', 'Berlin'])[i % 6 + 1],
         (ARRAY['mobile', 'desktop', 'tablet'])[i % 3 + 1]
  FROM generate_series(1, 1500) AS i;

  INSERT INTO url_scans (short_code, scanned_at, country, city, device_type)
  SELECT 't11sql', timestamptz '2026-03-01 00:00:30+00', c, c, NULL
  FROM unnest(ARRAY[NULL, NULL, NULL, '', '']) AS c;

  r := get_link_analytics('t11sql', NULL, false);

  IF (r->>'period_clicks')::int <> 1505 THEN
    RAISE EXCEPTION 'period_clicks: %', r->>'period_clicks';
  END IF;

  IF (SELECT sum((b->>'clicks')::int) FROM jsonb_array_elements(r->'buckets') b) <> 1505 THEN
    RAISE EXCEPTION 'bucket sum: %', r->'buckets';
  END IF;

  IF r->'buckets'->0->>'key' <> '2026-03-01'
     OR get_link_analytics('t11sql', NULL, true)->'buckets'->0->>'key' <> '2026-03-01T00' THEN
    RAISE EXCEPTION 'bucket keys: %', r->'buckets';
  END IF;

  IF r->'top_countries'->0 <> '{"value": "UA", "clicks": 750}'::jsonb THEN
    RAISE EXCEPTION 'top_countries: %', r->'top_countries';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements((r->'top_countries') || (r->'top_cities')) e
    WHERE coalesce(e->>'value', '') = ''
  ) THEN
    RAISE EXCEPTION 'NULL or empty in top lists: % %', r->'top_countries', r->'top_cities';
  END IF;

  IF NOT r->'devices' @> '[{"value": "unknown", "clicks": 5}, {"value": "mobile", "clicks": 500}]'::jsonb THEN
    RAISE EXCEPTION 'devices: %', r->'devices';
  END IF;

  IF jsonb_array_length(r->'recent_scans') <> 10
     OR (r->'recent_scans'->0->>'scanned_at')::timestamptz <> timestamptz '2026-03-01 00:00:00+00' + 1500 * interval '2 minutes'
     OR EXISTS (
       SELECT 1 FROM generate_series(0, 8) AS i
       WHERE (r->'recent_scans'->i->>'scanned_at')::timestamptz
          <= (r->'recent_scans'->(i + 1)->>'scanned_at')::timestamptz
     ) THEN
    RAISE EXCEPTION 'recent_scans: %', r->'recent_scans';
  END IF;

  r := get_link_analytics('t11sql', timestamptz '2026-03-03 00:00:00+00', false);

  IF (r->>'period_clicks')::int <> 61
     OR (r->>'earliest_scan_at')::timestamptz <> timestamptz '2026-03-01 00:00:30+00' THEN
    RAISE EXCEPTION 'since: % %', r->>'period_clicks', r->>'earliest_scan_at';
  END IF;

  IF has_function_privilege('anon', 'get_link_analytics(text, timestamptz, boolean)', 'execute')
     OR has_function_privilege('authenticated', 'get_link_analytics(text, timestamptz, boolean)', 'execute')
     OR NOT has_function_privilege('service_role', 'get_link_analytics(text, timestamptz, boolean)', 'execute') THEN
    RAISE EXCEPTION 'get_link_analytics privileges';
  END IF;

  DELETE FROM urls WHERE short_code = 't11sql';
END
$$;
