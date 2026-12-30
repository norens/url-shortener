import type { Metadata } from "next";
import { Page } from "@/components/Page";
import { BUTTON_VARIANTS } from "@/components/ui";
import { httpHref, LINK_CODE, withoutScheme } from "@/lib/links";

export const metadata: Metadata = {
  title: "Where this link goes | Qurl",
  robots: { index: false },
};

type Preview = { longUrl: string } | { problem: string; canRetry?: boolean };

const MISSING = { problem: "This link does not exist." };
const UNKNOWN = { problem: "Could not check this link.", canRetry: true };

async function loadPreview(code: string): Promise<Preview> {
  if (!LINK_CODE.test(code)) return MISSING;
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

  try {
    const res = await fetch(`${apiUrl}/api/resolve/${code}`, {
      cache: "no-store",
    });
    if (res.status === 404) return MISSING;
    const body = await res.json();
    if (res.ok) return { longUrl: body.long_url };
    if (res.status !== 410) return UNKNOWN;
    return {
      problem:
        body.error === "Link has expired"
          ? "This link has expired."
          : "This link is turned off.",
    };
  } catch {
    return UNKNOWN;
  }
}

type PreviewPageProps = { params: Promise<{ code: string }> };

export default async function PreviewPage({ params }: PreviewPageProps) {
  const { code } = await params;
  const preview = await loadPreview(code);
  const host = process.env.NEXT_PUBLIC_SHORT_URL ?? "http://localhost:8787";
  const shortUrl = `${host}/${code}`;

  if ("problem" in preview) {
    return (
      <Page>
        <h1 className="text-xl font-medium">{preview.problem}</h1>
        {preview.canRetry && (
          <a href={`/p/${code}`} className="mt-6 inline-block underline">
            Try again
          </a>
        )}
      </Page>
    );
  }

  return (
    <Page>
      <h1 className="text-[28px] leading-tight font-medium tracking-tight break-words text-link">
        {withoutScheme(shortUrl)}
      </h1>
      <p className="mt-4 text-mute">This link goes to</p>
      <p className="mt-1 [overflow-wrap:anywhere]">{preview.longUrl}</p>
      {httpHref(preview.longUrl) && (
        <a
          href={shortUrl}
          rel="nofollow"
          className={`mt-6 inline-flex items-center ${BUTTON_VARIANTS.primary}`}
        >
          Continue
        </a>
      )}
    </Page>
  );
}
