import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";

export const metadata: Metadata = { title: "Page not found | Qurl" };

export default function NotFound() {
  return (
    <Page>
      <h1 className="text-[28px] leading-tight font-medium tracking-tight">
        There is no page at this address
      </h1>
      <Link href="/" className="mt-6 inline-block underline">
        Go to the home page
      </Link>
    </Page>
  );
}
