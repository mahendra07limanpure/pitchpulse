"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
type Access = {
  mode: string;
  available: boolean;
  remaining: number;
  until: number;
  admin?: {
    count: number;
    rpm: number;
    model: string;
    used: number;
    left: number;
    usage: Record<string, string>;
  };
};
export function Controls({
  onCoverage,
}: {
  onCoverage: (value: boolean) => void;
}) {
  const [state, set] = useState<Access>(),
    [notice, tell] = useState(""),
    [now, tick] = useState(0),
    [guest, login] = useState(false);
  async function refresh(action?: string, mode?: string): Promise<void> {
    try {
      const r = await fetch(
        "/session/" + (mode ? "mode" : "access"),
        action || mode
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action, mode }),
            }
          : {},
      );
      if (r.status === 401) {
        login(true);
        if (action) tell("Sign in to enable coverage.");
        return;
      }
      const d = await r.json();
      if (!r.ok) {
        tell(d.error?.message ?? "Service unavailable");
        return;
      }
      if (mode) return void refresh();
      set(d);
      tick(Date.now());
      if (action) tell("");
    } catch {
      tell("Service unavailable");
    }
  }
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => tick(Date.now()), 1000),
      poll = setInterval(() => void refresh(), 30000);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
    };
  }, []);
  const active = state && state.mode === "on_demand" && state.until > now;
  useEffect(() => {
    onCoverage(!!state?.available && (!!active || state.mode === "always_on"));
  }, [state, active, onCoverage]);
  const admin = state?.admin;
  return (
    <section className="feed panels">
      <div>
        <h2>✦ AI commentary</h2>
        <p>
          Start shared coverage for everyone. Standard scorecard updates stay
          live.
        </p>
        {state && (
          <p>
            {state.mode.replace("_", " ")} ·{" "}
            {Math.ceil(
              (state.remaining + Math.max(0, state.until - now)) / 60000,
            )}{" "}
            min left today
          </p>
        )}
        {state && !state.available && <p>AI unavailable or budget exhausted</p>}
        {active ? (
          <>
            <p>
              {state?.available ? "AI Commentary Active" : "Session open"} ·{" "}
              {Math.ceil((state.until - now) / 1000)}s
            </p>
            <button onClick={() => void refresh("stop")}>
              Disable commentary
            </button>
          </>
        ) : state && state.mode !== "on_demand" ? null : (
          <button
            onClick={() =>
              guest
                ? tell("Sign in to enable coverage.")
                : void refresh("start")
            }
          >
            Enable AI Commentary
          </button>
        )}
        {guest && (
          <p>
            <Link href="/login">Sign in</Link> or{" "}
            <Link href="/signup">create an account</Link>
          </p>
        )}
        <p role="status">
          {notice ||
            (!!state?.until && state.until <= now ? "Session expired" : "")}
        </p>
        {admin && (
          <details>
            <summary>Admin · {admin.model}</summary>
            <p>
              {admin.rpm} calls this minute · {admin.count} sessions ·{" "}
              {admin.used} calls · {admin.left} remaining
            </p>
            {[
              "commentary",
              "ask",
              "moderation",
              "summary",
              "errors",
              "total_tokens",
            ].map((k) => (
              <p key={k}>
                {k} {admin.usage[k] ?? 0}
              </p>
            ))}
            {["always_on", "on_demand", "disabled"].map((m) => (
              <button key={m} onClick={() => void refresh(undefined, m)}>
                {m}
              </button>
            ))}
          </details>
        )}
      </div>
    </section>
  );
}
