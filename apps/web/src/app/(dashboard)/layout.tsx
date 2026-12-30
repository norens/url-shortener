import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Your links | Qurl" };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return children;
}
