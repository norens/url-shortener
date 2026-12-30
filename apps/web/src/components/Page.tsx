import Link from "next/link";
import type { ReactNode } from "react";

type PageProps = {
  home?: string;
  action?: { href: string; label: string };
  children: ReactNode;
};

export function Page({ home = "/", action, children }: PageProps) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-[688px] items-center justify-between p-6">
        <Link href={home} className="py-2 text-xl font-medium">
          Qurl
        </Link>
        {action && (
          <Link href={action.href} className="py-2.5">
            {action.label}
          </Link>
        )}
      </header>
      <main className="mx-auto w-full max-w-[688px] flex-1 px-6 pt-6 pb-16">
        {children}
      </main>
    </>
  );
}
