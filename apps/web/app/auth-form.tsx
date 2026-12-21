"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
export default function Auth({ signup }: { signup: boolean }) {
  const [visible, toggle] = useState(false);
  const [pending, busy] = useState(false);
  const [error, fail] = useState("");
  const [success, done] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    fail("");
    if (signup && !String(fields.name).trim()) {
      fail("Enter your name.");
      return;
    }
    busy(true);
    try {
      const response = await fetch(
        signup ? "/session/signup" : "/session/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fields),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        fail(data.error?.message || "Check your details and try again.");
        return;
      }
      done(true);
      window.setTimeout(() => window.location.replace("/"), 700);
    } catch {
      fail("Could not reach PitchPulse. Please retry.");
    } finally {
      busy(false);
    }
  }
  return (
    <main className="auth-screen">
      <div className="auth-wrap">
        <aside>
          <Link className="brand" href="/">
            <svg
              width="44"
              height="32"
              viewBox="0 0 56 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              aria-hidden="true"
            >
              <path d="M0 21h13l7-16 10 30 7-14h18" />
            </svg>
            PitchPulse
          </Link>
          <p>
            Every Ball. <br />
            Every Fan. <br />
            <em>Every Second.</em>
          </p>
        </aside>
        <section className="auth-panel">
          <h1>{signup ? "Create account" : "Welcome back"}</h1>
          <p>
            {signup
              ? "Join PitchPulse with your email."
              : "Log in to your PitchPulse account."}
          </p>
          <form onSubmit={submit}>
            {signup && (
              <>
                <label htmlFor="name">Name</label>
                <input
                  id="name"
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                  placeholder="Your name"
                />
              </>
            )}
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="fan@example.com"
            />
            <label htmlFor="password">Password</label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={visible ? "text" : "password"}
                autoComplete={signup ? "new-password" : "current-password"}
                required
                minLength={8}
                pattern=".{8,128}"
                title="Use 8 to 128 characters"
                placeholder="8–128 characters"
              />
              <button
                className="reveal"
                type="button"
                aria-controls="password"
                onClick={() => toggle(!visible)}
              >
                {visible ? "Hide" : "Show"}
              </button>
            </div>
            {error && <div role="alert">{error}</div>}
            <button className="submit" disabled={pending || success}>
              {pending
                ? "Please wait…"
                : success
                  ? "Signed in ✓"
                  : signup
                    ? "Create account"
                    : "Log in"}
            </button>
            <span role="status">
              {success ? "Success! Opening PitchPulse…" : ""}
            </span>
          </form>
          <p>
            {signup ? "Already a member?" : "New to PitchPulse?"}{" "}
            <Link href={signup ? "/login" : "/signup"}>
              {signup ? "Log in" : "Sign up"}
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
