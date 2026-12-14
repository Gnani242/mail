"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Spinner } from "./Spinner";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"form" | "demo" | null>(null);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending("form");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Unable to sign in.");
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  async function useDemo() {
    setError(null);
    setPending("demo");
    try {
      const response = await fetch("/api/auth/demo", { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Unable to open the demo account.");
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink-900">Welcome back</h1>
      <p className="mt-1.5 text-sm text-ink-500">Sign in to pick up where you left off.</p>

      <form onSubmit={signIn} className="mt-7 space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="email" className="label">
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="input"
            placeholder="you@company.com"
          />
        </div>

        <div>
          <label htmlFor="password" className="label">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="input"
            placeholder="Your password"
          />
        </div>

        <button type="submit" disabled={pending !== null} className="btn-primary w-full">
          {pending === "form" ? <Spinner /> : null}
          {pending === "form" ? "Signing in…" : "Sign in"}
          {pending !== "form" && <ArrowRight size={16} />}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-ink-200" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
          or
        </span>
        <span className="h-px flex-1 bg-ink-200" />
      </div>

      <button
        type="button"
        onClick={useDemo}
        disabled={pending !== null}
        className="btn-secondary w-full"
      >
        {pending === "demo" ? <Spinner /> : null}
        {pending === "demo" ? "Opening demo…" : "Explore the demo workspace"}
      </button>
      <p className="mt-2 text-center text-[11px] text-ink-400">
        Demo inbox is clearly labeled sample data.
      </p>
      <p className="mt-1.5 text-center text-[11px] text-ink-400">
        Demo login: <span className="font-mono text-ink-500">demo@mailmind.app</span> /{" "}
        <span className="font-mono text-ink-500">demo1234</span>
      </p>

      <p className="mt-6 text-center text-sm text-ink-500">
        New to MailMind?{" "}
        <Link href="/signup" className="link">
          Create an account
        </Link>
      </p>
    </div>
  );
}
