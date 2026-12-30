export type Env = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  URL_CACHE: KVNamespace;
  ENVIRONMENT: string;
  SHORT_URL_BASE: string;
  WEB_URL: string;
};

export const CF_HEADERS = {
  CONNECTING_IP: "cf-connecting-ip",
} as const;
