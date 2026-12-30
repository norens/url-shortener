"use client";

import { type LinkWithClicks, MAX_ALIAS_LENGTH } from "@qurl/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, StatusLine, TextField } from "@/components/ui";
import { apiDelete, apiPatch } from "@/lib/api";
import { parseLongUrl } from "@/lib/links";

type EditLinkFormProps = {
  link: LinkWithClicks;
  onSaved: (code: string) => void;
  onCancel: () => void;
};

export function EditLinkForm({ link, onSaved, onCancel }: EditLinkFormProps) {
  const [name, setName] = useState(link.short_code);
  const [destination, setDestination] = useState(link.long_url);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const path = `/api/links/${link.short_code}`;

  useEffect(() => nameField.current?.focus(), []);

  async function send(request: () => Promise<unknown>, code: string) {
    setSaving(true);
    setError("");
    try {
      await request();
      onSaved(code);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const alias = name.trim();
    const longUrl = parseLongUrl(destination) ?? destination.trim();
    const changes = {
      ...(alias !== link.short_code && { alias }),
      ...(longUrl !== link.long_url && { long_url: longUrl }),
    };
    if (Object.keys(changes).length === 0) return onCancel();
    send(() => apiPatch(path, changes), alias);
  }

  function toggle() {
    send(
      () =>
        link.is_active ? apiDelete(path) : apiPatch(path, { is_active: true }),
      link.short_code,
    );
  }

  return (
    <form onSubmit={save} className="mt-6">
      <TextField
        ref={nameField}
        label="Name"
        hint="If you change the name, the old short link stops working."
        required
        maxLength={MAX_ALIAS_LENGTH}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label="Destination"
        required
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={destination}
        onChange={(event) => setDestination(event.target.value)}
        className="mt-4"
      />
      <StatusLine tone="danger">{error}</StatusLine>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving}>
          Save
        </Button>
        <Button variant="plain" onClick={onCancel} className="px-4">
          Cancel
        </Button>
        <Button
          variant="plain"
          onClick={toggle}
          disabled={saving}
          className="ml-auto"
        >
          {link.is_active ? "Turn off" : "Turn on"}
        </Button>
      </div>
    </form>
  );
}
