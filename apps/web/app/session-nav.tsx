"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export function SessionNav() {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/session/me", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) return setName("");
        if (!r.ok) throw Error();
        setName((await r.json()).user.name);
      })
      .catch(() => setError(true));
  }, []);
  async function logout() {
    try {
      const r = await fetch("/session/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!r.ok) throw Error();
      setName("");
      window.location.reload();
    } catch {
      setError(true);
    }
  }
  return (
    <nav className="ml-auto flex items-center gap-3 text-sm">
      {error && <span role="alert">Session unavailable</span>}
      {name === null ? null : name ? (
        <>
          <span className="max-w-28 truncate">Hi, {name}</span>
          <button onClick={logout}>Log out</button>
        </>
      ) : (
        <>
          <Link href="/login">Log in</Link>
          <Link
            className="rounded-full bg-[#bafb56] px-4 py-2 text-slate-950"
            href="/signup"
          >
            Sign up
          </Link>
        </>
      )}
    </nav>
  );
}
