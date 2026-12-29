CREATE TABLE urls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  short_code VARCHAR(10) UNIQUE NOT NULL,
  long_url TEXT NOT NULL,
  title VARCHAR(255),
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_urls_user_id ON urls(user_id);
CREATE INDEX idx_urls_short_code ON urls(short_code);

CREATE TABLE click_totals (
  short_code VARCHAR(10) PRIMARY KEY REFERENCES urls(short_code) ON DELETE CASCADE,
  total_clicks BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE url_scans (
  id BIGSERIAL PRIMARY KEY,
  short_code VARCHAR(10) NOT NULL REFERENCES urls(short_code) ON DELETE CASCADE,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  country VARCHAR(2),
  city VARCHAR(100),
  user_agent TEXT,
  referer TEXT,
  device_type VARCHAR(10)
);

CREATE INDEX idx_scans_short_code ON url_scans(short_code);
CREATE INDEX idx_scans_scanned_at ON url_scans(scanned_at DESC);
CREATE INDEX idx_scans_short_code_scanned_at ON url_scans(short_code, scanned_at DESC);

ALTER TABLE urls ENABLE ROW LEVEL SECURITY;
ALTER TABLE click_totals ENABLE ROW LEVEL SECURITY;
ALTER TABLE url_scans ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION handle_new_url()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.click_totals (short_code)
  VALUES (NEW.short_code);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_url_created
  AFTER INSERT ON urls
  FOR EACH ROW EXECUTE FUNCTION handle_new_url();

CREATE OR REPLACE FUNCTION increment_clicks(code TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE click_totals
  SET total_clicks = total_clicks + 1, updated_at = now()
  WHERE short_code = code;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION handle_new_url() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION increment_clicks(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_clicks(TEXT) TO service_role;
