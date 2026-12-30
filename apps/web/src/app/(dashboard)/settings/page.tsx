"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Page } from "@/components/Page";
import { Button, LoadError } from "@/components/ui";
import { useApiSWR } from "@/hooks/useApiSWR";
import { useAuth } from "@/hooks/useAuth";
import { createClient } from "@/lib/supabase/client";

type Account = { links_count: number; links_limit: number };

export default function SettingsPage() {
  const [email, setEmail] = useState<string>();
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme } = useTheme();
  const { signOut } = useAuth();
  const { data, error, mutate } = useApiSWR<Account>("/api/me");

  useEffect(() => {
    setMounted(true);
    createClient()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email));
  }, []);

  return (
    <Page home="/links" action={{ href: "/links", label: "All links" }}>
      <h1 className="text-[28px] leading-tight font-medium tracking-tight">
        Settings
      </h1>
      <p className="mt-6 min-h-6 break-words">{email}</p>
      {error ? (
        <LoadError error={error} onRetry={() => mutate()} />
      ) : (
        <p className="text-mute">
          {data
            ? `${data.links_count} of ${data.links_limit} links used`
            : "Loading"}
        </p>
      )}
      <div className="mt-6 flex h-11 items-center justify-between border-y border-line py-7">
        <label htmlFor="theme">Theme</label>
        {mounted && (
          <select
            id="theme"
            value={theme}
            onChange={(event) => setTheme(event.target.value)}
            className="h-11 bg-bg"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        )}
      </div>
      <Button variant="outline" onClick={signOut} className="mt-6">
        Sign out
      </Button>
    </Page>
  );
}
