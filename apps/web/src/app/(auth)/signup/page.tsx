"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { TextField } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const { signUp, error, loading } = useAuth();

  async function handleSignup(event: FormEvent) {
    event.preventDefault();
    if (await signUp(email, password)) setSent(true);
  }

  if (sent) {
    return (
      <div role="status">
        <h1 className="text-[28px] leading-tight font-medium tracking-tight">
          Check your email
        </h1>
        <p className="mt-4 break-words">
          We sent a confirmation link to {email}. Open it to start using your
          account.
        </p>
        <Link href="/login" className="mt-6 inline-block underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <AuthForm
      title="Sign up"
      error={error}
      loading={loading}
      submitLabel="Sign up"
      loadingLabel="Signing up"
      onSubmit={handleSignup}
      footer={
        <p>
          Already have an account?{" "}
          <Link href="/login" className="text-ink underline">
            Sign in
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
        autoComplete="new-password"
        required
        minLength={6}
        hint="At least 6 characters"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
    </AuthForm>
  );
}
