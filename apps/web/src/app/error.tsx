"use client";

import { useEffect } from "react";
import { Page } from "@/components/Page";
import { Button } from "@/components/ui";

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Page>
      <h1 className="text-[28px] leading-tight font-medium tracking-tight">
        This page did not load
      </h1>
      <Button onClick={reset} className="mt-6">
        Try again
      </Button>
    </Page>
  );
}
