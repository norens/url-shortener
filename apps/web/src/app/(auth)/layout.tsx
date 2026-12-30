import type { ReactNode } from "react";
import { Page } from "@/components/Page";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <Page>
      <div className="max-w-96 pt-6">{children}</div>
    </Page>
  );
}
