const BOT_UA =
  /(?<!cu)bot\b|crawl|spider|facebookexternalhit|^whatsapp\/|preview/i;

export function isBot(userAgent: string | null): boolean {
  return userAgent !== null && BOT_UA.test(userAgent);
}
