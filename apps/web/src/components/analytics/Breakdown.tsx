"use client";

import type { AnalyticsResponse } from "@qurl/shared";
import { useState } from "react";
import { Button } from "@/components/ui";

const TABS = ["Sources", "Countries", "Devices"] as const;
const MAX_ENTRIES = 5;
const regions = new Intl.DisplayNames("en", { type: "region" });

function countryName(code: string): string {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

function entries(analytics: AnalyticsResponse, tab: (typeof TABS)[number]) {
  if (tab === "Sources") {
    return analytics.top_referers.map(({ referer, clicks }) => ({
      name: referer ?? "Opened directly",
      clicks,
    }));
  }
  if (tab === "Countries") {
    return analytics.top_countries.map(({ country, clicks }) => ({
      name: countryName(country),
      clicks,
    }));
  }
  const { mobile, desktop, tablet, unknown } = analytics.devices;
  return [
    { name: "Mobile", clicks: mobile },
    { name: "Desktop", clicks: desktop },
    { name: "Tablet", clicks: tablet },
    { name: "Unknown", clicks: unknown },
  ]
    .filter(({ clicks }) => clicks > 0)
    .sort((a, b) => b.clicks - a.clicks);
}

export function Breakdown({ analytics }: { analytics: AnalyticsResponse }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Sources");
  const rows = entries(analytics, tab).slice(0, MAX_ENTRIES);

  return (
    <section aria-label="Where clicks came from" className="mt-12">
      <div className="flex gap-6">
        {TABS.map((name) => (
          <Button
            key={name}
            variant="plain"
            aria-pressed={name === tab}
            onClick={() => setTab(name)}
            className={`border-b-2 ${name === tab ? "border-ink" : "border-transparent text-mute"}`}
          >
            {name}
          </Button>
        ))}
      </div>
      {rows.length === 0 && <p className="mt-4 text-mute">Nothing recorded.</p>}
      <ul className="mt-2">
        {rows.map(({ name, clicks }) => (
          <li
            key={name}
            className="flex justify-between gap-4 border-b border-line py-3"
          >
            <span className="min-w-0 break-words">{name}</span>
            <span className="text-mute">
              {Math.round((clicks / analytics.period_clicks) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
