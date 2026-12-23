"use client";
import { useEffect, useState } from "react";
import type { Update } from "@pitchpulse/shared";
export function useLines(status: string) {
  const [lines, set] = useState<Record<number, string>>({});
  useEffect(() => {
    function update(e: Event) {
      const u = (e as CustomEvent<Update>).detail;
      if (u.type === "commentary")
        set((old) =>
          Object.fromEntries(
            Object.entries({ ...old, [u.ballSeq]: u.text }).slice(-200),
          ),
        );
    }
    window.addEventListener("pitch-update", update);
    if (status === "Live")
      fetch("/session/commentary")
        .then((r) => r.json())
        .then((d) =>
          set((old) => ({
            ...Object.fromEntries(
              d.lines.map((l: { seq: number; commentary: string }) => [
                l.seq,
                l.commentary,
              ]),
            ),
            ...old,
          })),
        )
        .catch(() => {});
    return () => window.removeEventListener("pitch-update", update);
  }, [status]);
  return lines;
}
export function Ask() {
  const [q, set] = useState(""),
    [busy, wait] = useState(false),
    [history, add] = useState<string[]>([]);
  async function ask(question: string) {
    if (!question.trim() || busy) return;
    wait(true);
    try {
      const r = await fetch("/session/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      if (r.status === 401) {
        add((h) => ["Sign in to ask the match.", ...h.slice(0, 7)]);
        return;
      }
      const d = await r.json();
      add((h) => [
        question +
          " — " +
          (r.ok ? d.answer + " (" + d.source + ")" : d.error.message),
        ...h.slice(0, 7),
      ]);
      set("");
    } catch {
      add((h) => ["Unable to reach the match. Try again.", ...h.slice(0, 7)]);
    } finally {
      wait(false);
    }
  }
  return (
    <details className="feed panels">
      <summary>Ask the match</summary>
      <div>
        {[
          "Who is the top scorer?",
          "What happened in the last over?",
          "Current run rate",
          "How many sixes have been hit?",
          "Required run rate",
        ].map((s) => (
          <button key={s} disabled={busy} onClick={() => ask(s)}>
            {s}
          </button>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <label htmlFor="question">Your question</label>
          <input
            required
            id="question"
            maxLength={240}
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          <button disabled={busy}>{busy ? "Checking…" : "Ask"}</button>
        </form>
        <div className="conversation" aria-live="polite" aria-busy={busy}>
          {history.map((line, i) => (
            <p key={i}>
              {line.startsWith("Sign in") ? <a href="/login">{line}</a> : line}
            </p>
          ))}
        </div>
      </div>
    </details>
  );
}
