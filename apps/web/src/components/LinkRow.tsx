import type { LinkWithClicks } from "@qurl/shared";
import Link from "next/link";
import { Button } from "@/components/ui";
import { linkState, withoutScheme } from "@/lib/links";

type LinkRowProps = {
  link: LinkWithClicks;
  copied: boolean;
  onCopy: () => void;
};

export function LinkRow({ link, copied, onCopy }: LinkRowProps) {
  const state = linkState(link);
  const clicks = `${link.total_clicks.toLocaleString("en-US")} ${link.total_clicks === 1 ? "click" : "clicks"}`;
  const note = { active: clicks, expired: "Expired", off: "Turned off" }[state];
  const action = copied ? "Copied" : "Copy";

  return (
    <li className="flex items-center gap-4 border-b border-line py-3">
      <div className="min-w-0 flex-1">
        <Link
          href={`/links/${link.short_code}`}
          className={`block truncate ${state === "active" ? "text-link" : "text-mute"}`}
        >
          {link.short_code}
        </Link>
        <p className="truncate text-mute">{withoutScheme(link.long_url)}</p>
      </div>
      <span className="shrink-0 text-mute">{note}</span>
      <Button
        variant="plain"
        onClick={onCopy}
        aria-label={`${action} ${withoutScheme(link.short_url)}`}
        className="min-w-16 shrink-0 text-right"
      >
        {action}
      </Button>
    </li>
  );
}
