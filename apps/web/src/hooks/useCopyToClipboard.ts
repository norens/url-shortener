"use client";

import { useCallback, useState } from "react";

export function useCopyToClipboard(timeout = 2000) {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        return false;
      }
      setCopied(text);
      setTimeout(() => setCopied(null), timeout);
      return true;
    },
    [timeout],
  );

  return { copied, copy };
}
