DO $$
DECLARE
  code TEXT := rpad('t13sql', 50, 'x');
  r JSONB;
BEGIN
  INSERT INTO urls (short_code, long_url) VALUES (code, 'https://example.com/t13');

  INSERT INTO url_scans (short_code, referer)
  SELECT code, ref
  FROM unnest(ARRAY[
    'https://www.linkedin.com/feed',
    'https://LinkedIn.com/in/x',
    'https://user@WWW.Example.com:8443/x?y',
    'not a url',
    'https://not a url',
    NULL
  ]) AS ref;

  r := get_link_analytics(code, NULL, false);
  IF r->'top_referers' IS DISTINCT FROM '[{"value": "", "clicks": 3}, {"value": "linkedin.com", "clicks": 2}, {"value": "example.com", "clicks": 1}]'::jsonb THEN
    RAISE EXCEPTION 'top_referers: %', r->'top_referers';
  END IF;

  UPDATE urls SET short_code = 'renamed' WHERE short_code = code;
  IF (SELECT count(*) FROM url_scans WHERE short_code = 'renamed') <> 6
     OR NOT EXISTS (SELECT 1 FROM click_totals WHERE short_code = 'renamed') THEN
    RAISE EXCEPTION 'rename did not cascade';
  END IF;

  DELETE FROM urls WHERE short_code = 'renamed';
  IF EXISTS (SELECT 1 FROM url_scans WHERE short_code = 'renamed')
     OR EXISTS (SELECT 1 FROM click_totals WHERE short_code = 'renamed') THEN
    RAISE EXCEPTION 'delete did not cascade';
  END IF;
END
$$;
