"use client";

import type {
  LinkWithClicks,
  PaginatedResponse,
  ShortenResponse,
} from "@qurl/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { LinkRow } from "@/components/LinkRow";
import { Page } from "@/components/Page";
import { Button, StatusLine, TextField } from "@/components/ui";
import { useApiSWR } from "@/hooks/useApiSWR";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { apiPost } from "@/lib/api";
import { parseLongUrl, withoutScheme } from "@/lib/links";

const PAGE_SIZE = 20;
const FIELD_LABEL = "Paste a link to shorten, or type to search";
const EDITABLE = "input, textarea, select, [contenteditable]";

export default function LinksPage() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [perPage, setPerPage] = useState(PAGE_SIZE);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const { copied, copy } = useCopyToClipboard();
  const { mutate: mutateAll } = useSWRConfig();

  const longUrl = parseLongUrl(text);
  const search = longUrl ? "" : text.trim();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const pasted = event.clipboardData?.getData("text").trim();
      if (!pasted || (event.target as Element).closest?.(EDITABLE)) return;
      event.preventDefault();
      setText(pasted);
      setStatus("");
      field.current?.focus();
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const { data, error, isLoading, mutate } = useApiSWR<
    PaginatedResponse<LinkWithClicks>
  >(
    `/api/links?page=1&per_page=${perPage}&search=${encodeURIComponent(query)}`,
    { keepPreviousData: true },
  );

  function report(message: string, isError = false) {
    setStatus(message);
    setFailed(isError);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!longUrl || busy.current) return;

    busy.current = true;
    setCreating(true);
    report("");
    try {
      const link = await apiPost<ShortenResponse>("/api/shorten", {
        long_url: longUrl,
      });
      const ok = await copy(link.short_url);
      report(`${ok ? "Copied" : "Created"} ${withoutScheme(link.short_url)}`);
      setText("");
      setQuery("");
      mutateAll(
        (key) => typeof key === "string" && key.startsWith("/api/links?"),
      );
    } catch (err) {
      report((err as Error).message, true);
    } finally {
      busy.current = false;
      setCreating(false);
    }
  }

  async function copyRow(shortUrl: string) {
    const ok = await copy(shortUrl);
    report(
      ok ? "" : `Your browser blocked copying. The link is ${shortUrl}`,
      !ok,
    );
  }

  return (
    <Page action={{ href: "/settings", label: "Settings" }}>
      <h1 className="sr-only">Your links</h1>
      <form onSubmit={create} className="flex flex-wrap gap-2">
        <TextField
          ref={field}
          label={FIELD_LABEL}
          hideLabel
          placeholder={FIELD_LABEL}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            report("");
          }}
          className="flex-[1_1_260px]"
        />
        {longUrl && (
          <Button type="submit" disabled={creating}>
            Shorten
          </Button>
        )}
      </form>
      <StatusLine tone={failed ? "danger" : "mute"}>{status}</StatusLine>

      {error && (
        <div role="alert" className="mt-4">
          <p className="text-danger">{error.message}</p>
          <Button variant="outline" onClick={() => mutate()} className="mt-3">
            Try again
          </Button>
        </div>
      )}
      {isLoading && !data && <p className="mt-4 text-mute">Loading</p>}
      {data && data.data.length > 0 && (
        <ul className="mt-4">
          {data.data.map((link) => (
            <LinkRow
              key={link.id}
              link={link}
              copied={copied === link.short_url}
              onCopy={() => copyRow(link.short_url)}
            />
          ))}
        </ul>
      )}
      {data && !isLoading && data.data.length === 0 && (
        <p className="mt-6">
          {query
            ? "Nothing found. Try part of the name or address."
            : "Paste your first link above."}
        </p>
      )}
      {data && data.total > data.data.length && (
        <Button
          variant="outline"
          onClick={() => setPerPage(perPage + PAGE_SIZE)}
          className="mt-6"
        >
          Show more
        </Button>
      )}
    </Page>
  );
}
