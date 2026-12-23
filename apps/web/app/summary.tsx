"use client";
import type { Summary, Update } from "@pitchpulse/shared";
import { useEffect, useState } from "react";
export function Summaries({ status }: { status: string }) {
  const [rows, set] = useState<Summary[]>([]),
    [notice, tell] = useState("Loading highlights…");
  useEffect(() => {
    let active = true;
    function merge(data: Summary[]) {
      if (active)
        set((old) =>
          [...new Map([...old, ...data].map((r) => [r.inningsId, r])).values()]
            .sort(
              (a, b) => b.matchCycle - a.matchCycle || b.innings - a.innings,
            )
            .slice(0, 10),
        );
    }
    function receive(e: Event) {
      const d = (e as CustomEvent<Update>).detail;
      if (d.type === "innings_summary") merge([d]);
    }
    window.addEventListener("pitch-update", receive);
    fetch("/session/summaries")
      .then(async (r) => {
        if (!r.ok) throw Error();
        merge((await r.json()).summaries);
        if (active) tell("No completed summaries yet.");
      })
      .catch(() => {
        if (active) tell("Highlights unavailable.");
      });
    return () => {
      active = false;
      window.removeEventListener("pitch-update", receive);
    };
  }, [status]);
  return (
    <details className="feed panels">
      <summary>Innings highlights</summary>
      {!rows.length && <p>{notice}</p>}
      {rows.map((r) => (
        <article key={r.inningsId}>
          <h3 className="text-lime-300">
            Cycle {r.matchCycle} · Innings {r.innings} ·{" "}
            {r.source === "AI" ? "AI selection" : "Standard"}
          </h3>
          {r.highlights.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </article>
      ))}
    </details>
  );
}
