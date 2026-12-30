import { describe, expect, it } from "vitest";
import { isBot } from "../lib/bot.js";

describe("isBot", () => {
  it.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "TelegramBot (like TwitterBot)",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "facebookexternalhit/1.1",
    "WhatsApp/2.23.20.0",
    "LinkedInBot/1.0",
    "SkypeUriPreview Preview/0.5",
  ])("treats %s as a bot", (ua) => expect(isBot(ua)).toBe(true));

  it.each([
    null,
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36",
  ])("treats %s as a person", (ua) => expect(isBot(ua)).toBe(false));
});
