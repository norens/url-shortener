"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { TextField } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [unfinished, setUnfinished] = useState(false);
  const { signIn, signInWithGoogle, error, loading } = useAuth();

  useEffect(() => {
    setUnfinished(new URLSearchParams(window.location.search).has("error"));
  }, []);

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setUnfinished(false);
    await signIn(email, password);
  }

  return (
    <AuthForm
      title="Sign in"
      error={error || (unfinished ? "Sign-in did not finish. Try again." : "")}
      loading={loading}
      submitLabel="Sign in"
      loadingLabel="Signing in"
      onSubmit={handleLogin}
      onGoogleAuth={signInWithGoogle}
      footer={
        <p>
          No account yet?{" "}
          <Link href="/signup" className="text-ink underline">
            Sign up
          </Link>
        </p>
      }
    >
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
    </AuthForm>
  );
}
