export const MAX_NAME_LENGTH = 50;
export const LINK_CODE = /^[\w-]+$/;

const HTTP_URL = /^https?:\/\//i;
const DOMAIN_WITH_PATH = /^[^\s/@:]+\.\p{L}[\p{L}\d-]+(:\d+)?\/\S*$/iu;

export function parseLongUrl(text: string): string | null {
  const trimmed = text.trim();
  const url = DOMAIN_WITH_PATH.test(trimmed) ? `https://${trimmed}` : trimmed;
  return HTTP_URL.test(url) && URL.canParse(url) ? url : null;
}

export function withoutScheme(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

export function linkState(
  link: { is_active: boolean; expires_at: string | null },
  now = new Date(),
): "active" | "expired" | "off" {
  if (!link.is_active) return "off";
  if (link.expires_at && new Date(link.expires_at) <= now) return "expired";
  return "active";
}

export function httpHref(url: string): string | undefined {
  return HTTP_URL.test(url) && URL.canParse(url) ? url : undefined;
}

export function clicksLabel(clicks: number): string {
  return `${clicks.toLocaleString("en-US")} ${clicks === 1 ? "click" : "clicks"}`;
}

export const STATE_LABELS = { off: "Turned off", expired: "Expired" };

export function copyBlocked(shortUrl: string): string {
  return `Your browser blocked copying. The link is ${shortUrl}`;
}
