import type { LinkWithClicks } from "@qurl/shared";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { SWRConfig } from "swr";

export function renderWithSWR(ui: ReactElement) {
  return render(
    <SWRConfig
      value={{
        provider: () => new Map(),
        dedupingInterval: 0,
        shouldRetryOnError: false,
      }}
    >
      {ui}
    </SWRConfig>,
  );
}

export function link(
  short_code: string,
  over: Partial<LinkWithClicks> = {},
): LinkWithClicks {
  return {
    id: short_code,
    user_id: "u1",
    short_code,
    short_url: `https://q.nazarf.dev/${short_code}`,
    long_url: `https://www.example.com/${short_code}/`,
    title: null,
    is_active: true,
    expires_at: null,
    created_at: "2026-12-30T00:00:00Z",
    updated_at: "2026-12-30T00:00:00Z",
    total_clicks: 0,
    ...over,
  };
}
