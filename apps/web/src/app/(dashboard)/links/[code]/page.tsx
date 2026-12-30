"use client";

import type { AnalyticsResponse, LinkWithClicks } from "@qurl/shared";
import { useRouter } from "next/navigation";
import { use, useRef, useState } from "react";
import { Breakdown } from "@/components/analytics/Breakdown";
import { ClicksChart } from "@/components/analytics/ClicksChart";
import { EditLinkForm } from "@/components/EditLinkForm";
import { Page } from "@/components/Page";
import { QrCode } from "@/components/QrCode";
import { Button, LoadError, StatusLine } from "@/components/ui";
import { useApiSWR } from "@/hooks/useApiSWR";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import {
  clicksLabel,
  copyBlocked,
  linkState,
  STATE_LABELS,
  withoutScheme,
} from "@/lib/links";

type LinkPageProps = { params: Promise<{ code: string }> };

export default function LinkPage({ params }: LinkPageProps) {
  const { code } = use(params);
  const {
    data: link,
    error,
    mutate,
  } = useApiSWR<LinkWithClicks>(`/api/links/${code}`);

  return (
    <Page home="/links" action={{ href: "/links", label: "All links" }}>
      {error?.message === "Link not found" ? (
        <h1 className="text-xl font-medium">Link not found</h1>
      ) : link ? (
        <>
          <LinkHeader link={link} onChanged={() => mutate()} />
          <Clicks code={code} />
        </>
      ) : error ? (
        <LoadError error={error} onRetry={() => mutate()} />
      ) : (
        <p className="text-mute">Loading</p>
      )}
    </Page>
  );
}

type LinkHeaderProps = { link: LinkWithClicks; onChanged: () => void };

function LinkHeader({ link, onChanged }: LinkHeaderProps) {
  const [editing, setEditing] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const { copied, copy } = useCopyToClipboard();
  const state = linkState(link);

  function close() {
    setEditing(false);
    editButton.current?.focus();
  }

  function onSaved(code: string) {
    close();
    if (code === link.short_code) onChanged();
    else router.replace(`/links/${code}`);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-[1_1_260px]">
          <h1
            className={`text-[28px] leading-tight font-medium tracking-tight break-words ${state === "active" ? "text-link" : "text-mute"}`}
          >
            {withoutScheme(link.short_url)}
          </h1>
          <p className="mt-1 text-mute [overflow-wrap:anywhere]">
            {withoutScheme(link.long_url)}
          </p>
          {state !== "active" && <p className="mt-1">{STATE_LABELS[state]}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            ref={editButton}
            variant="outline"
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            Edit
          </Button>
          <Button
            variant="outline"
            aria-expanded={showQr}
            onClick={() => setShowQr(!showQr)}
          >
            QR code
          </Button>
          <Button
            variant="compact"
            onClick={async () => setBlocked(!(await copy(link.short_url)))}
            className="min-w-22"
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
      <StatusLine tone="danger">
        {blocked && copyBlocked(link.short_url)}
      </StatusLine>
      {showQr && <QrCode shortUrl={link.short_url} code={link.short_code} />}
      {editing && (
        <EditLinkForm link={link} onSaved={onSaved} onCancel={close} />
      )}
    </>
  );
}

function Clicks({ code }: { code: string }) {
  const [period, setPeriod] = useState("7d");
  const { data, error, mutate } = useApiSWR<AnalyticsResponse>(
    `/api/analytics/${code}?period=${period}`,
    { keepPreviousData: true },
  );

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-xl font-medium">
          {data && !error ? clicksLabel(data.period_clicks) : "Clicks"}
        </h2>
        <select
          aria-label="Period"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
          className="h-11 bg-bg"
        >
          <option value="24h">Last 24 hours</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
        </select>
      </div>
      {error ? (
        <LoadError error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <p className="mt-4 text-mute">Loading</p>
      ) : data.period_clicks === 0 ? (
        <p className="mt-4 text-mute">No clicks in this period.</p>
      ) : (
        <>
          <ClicksChart
            data={data.daily_clicks}
            hourly={data.period === "24h"}
          />
          <Breakdown analytics={data} />
        </>
      )}
    </>
  );
}
