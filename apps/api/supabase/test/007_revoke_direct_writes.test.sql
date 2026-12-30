DO $$
DECLARE
  r TEXT;
  t TEXT;
  p TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH t IN ARRAY ARRAY['public.urls', 'public.profiles'] LOOP
      FOREACH p IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] LOOP
        IF has_table_privilege(r, t, p) THEN
          RAISE EXCEPTION '% still has % on %', r, p, t;
        END IF;
        IF p IN ('INSERT', 'UPDATE') AND has_any_column_privilege(r, t, p) THEN
          RAISE EXCEPTION '% still has column % on %', r, p, t;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  FOREACH t IN ARRAY ARRAY['public.urls', 'public.profiles'] LOOP
    FOREACH p IN ARRAY ARRAY['INSERT', 'UPDATE'] LOOP
      IF NOT has_table_privilege('service_role', t, p) THEN
        RAISE EXCEPTION 'service_role lost % on %', p, t;
      END IF;
    END LOOP;
  END LOOP;
END
$$;
