DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.url_scans'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.click_totals'::regclass) THEN
    RAISE EXCEPTION 'row level security is off on url_scans or click_totals';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('url_scans', 'click_totals')) THEN
    RAISE EXCEPTION 'url_scans or click_totals has a policy';
  END IF;

  IF has_function_privilege('anon', 'public.increment_clicks(text)', 'execute')
     OR has_function_privilege('authenticated', 'public.increment_clicks(text)', 'execute')
     OR NOT has_function_privilege('service_role', 'public.increment_clicks(text)', 'execute') THEN
    RAISE EXCEPTION 'increment_clicks privileges';
  END IF;

  IF has_function_privilege('anon', 'public.handle_new_url()', 'execute')
     OR has_function_privilege('authenticated', 'public.handle_new_url()', 'execute') THEN
    RAISE EXCEPTION 'handle_new_url privileges';
  END IF;
END
$$;
