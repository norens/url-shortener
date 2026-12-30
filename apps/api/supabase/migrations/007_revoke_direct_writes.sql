REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON profiles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON urls FROM anon, authenticated;

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Users can insert own urls" ON urls;
DROP POLICY IF EXISTS "Users can update own urls" ON urls;
DROP POLICY IF EXISTS "Users can delete own urls" ON urls;
