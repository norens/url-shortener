import { clicksLabel } from "@/lib/links";

type ClicksChartProps = {
  data: { date: string; clicks: number }[];
  hourly: boolean;
};

function bucketLabel(date: string, hourly: boolean): string {
  if (hourly) return `${date.slice(11, 13)}:00`;
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function ClicksChart({ data, hourly }: ClicksChartProps) {
  const max = Math.max(1, ...data.map(({ clicks }) => clicks));
  const bars = data.map(({ date, clicks }) => ({
    date,
    clicks,
    label: bucketLabel(date, hourly),
  }));

  return (
    <>
      <div
        role="img"
        aria-label={`Clicks: ${bars.map(({ label, clicks }) => `${label} ${clicks}`).join(", ")}`}
        className="mt-4 flex h-[120px] items-end justify-between gap-1 border-b border-line"
      >
        {bars.map(({ date, label, clicks }) => (
          <div
            key={date}
            title={`${label}: ${clicksLabel(clicks)}`}
            className={`min-w-0 max-w-3 flex-1 rounded-t-xs bg-edge ${clicks ? "min-h-0.5" : ""}`}
            style={{ height: `${(clicks / max) * 100}%` }}
          />
        ))}
      </div>
      <div aria-hidden="true" className="mt-2 flex justify-between text-mute">
        <span>{bars[0]?.label}</span>
        {bars.length > 1 && <span>{bars.at(-1)?.label}</span>}
      </div>
    </>
  );
}
