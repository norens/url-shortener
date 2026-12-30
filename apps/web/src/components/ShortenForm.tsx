"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { Button, StatusLine, TextField } from "@/components/ui";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { request } from "@/lib/api";
import { copyBlocked, withoutScheme } from "@/lib/links";

const BARE_DOMAIN = /^[^\s:/]+\.[^\s]+$/;

export function ShortenForm() {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [shortUrl, setShortUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const { copied, copy } = useCopyToClipboard();

  async function shorten(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || busy.current) return;

    busy.current = true;
    setLoading(true);
    setError("");
    try {
      const link = await request<{ short_url: string }>(
        "/api/shorten/anonymous",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: BARE_DOMAIN.test(trimmed) ? `https://${trimmed}` : trimmed,
          }),
        },
      );
      setShortUrl(link.short_url);
      setText((current) => (current === text ? "" : current));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  async function copyShortUrl() {
    setError((await copy(shortUrl)) ? "" : copyBlocked(shortUrl));
  }

  return (
    <>
      <form onSubmit={shorten} className="mt-6 flex flex-wrap gap-2">
        <TextField
          label="Long link"
          hideLabel
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Paste a link"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="flex-[1_1_260px]"
        />
        <Button type="submit" disabled={loading}>
          Shorten
        </Button>
      </form>
      <StatusLine>
        {error && <span className="block text-danger">{error}</span>}
        {shortUrl && (
          <span className="flex flex-wrap items-center justify-between gap-x-4">
            <a href={shortUrl} className="text-xl break-all text-link">
              {withoutScheme(shortUrl)}
            </a>
            <Button
              variant="plain"
              onClick={copyShortUrl}
              className="font-medium text-ink"
            >
              {copied === shortUrl ? "Copied" : "Copy"}
            </Button>
          </span>
        )}
        {!error && !shortUrl && (
          <>
            Works without an account for 7 days.{" "}
            <Link href="/signup" className="underline">
              Sign up
            </Link>{" "}
            to keep links and count clicks.
          </>
        )}
      </StatusLine>
    </>
  );
}
