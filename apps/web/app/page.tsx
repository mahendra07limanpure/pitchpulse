"use client";
import { useEffect, useState } from "react";
import {
  matchesSchema,
  historySchema,
  type Delivery,
  type MatchView,
} from "@pitchpulse/shared";
import { SessionNav } from "./session-nav";
const url = process.env.NEXT_PUBLIC_API_URL + "/api/matches";
async function get(path: string, signal: AbortSignal) {
  const res = await fetch(url + path, { cache: "no-store", signal });
  if (!res.ok) throw Error();
  return res.json();
}
function label(b: Delivery) {
  return b.isWicket
    ? "W"
    : b.extraType === "WIDE"
      ? "Wd"
      : b.extraType
        ? "Nb"
        : String(b.runs);
}
export default function Home() {
  const [data, setData] = useState<{ match?: MatchView; balls: Delivery[] }>();
  const [offline, setOffline] = useState(false);
  const [depth, setDepth] = useState(24);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(5000),
        ]);
        const match = matchesSchema
          .parse(await get("", signal))
          .matches.find((m) => m.id === "demo");
        const balls = match
          ? historySchema
              .parse(
                await get(
                  "/demo/balls?since=" +
                    Math.max(0, match.lastSequence - depth),
                  signal,
                ),
              )
              .balls.filter((b) => b.seq <= match.lastSequence)
              .reverse()
          : [];
        if (!controller.signal.aborted) {
          setData({ match, balls });
          setOffline(false);
        }
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 2000);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [depth]);
  const m = data?.match,
    b = data?.balls ?? [];
  return (
    <main className="centre">
      <header className="flex flex-wrap items-center gap-3">
        <strong className="text-xl tracking-tight">
          <span className="text-lime-300">ϟ</span> PitchPulse
        </strong>
        <SessionNav />
      </header>
      <div className="flex flex-wrap justify-between gap-2 py-6">
        <h1 className="text-2xl font-bold">Match centre</h1>
        <span role="status" className="self-center text-sm">
          {offline
            ? "Connection lost · Retrying…"
            : !data
              ? "Connecting…"
              : "Connected · REST polling"}
        </span>
      </div>
      {!m ? (
        <p>
          {offline
            ? "Scores unavailable. Reconnecting…"
            : data
              ? "No match available."
              : "Loading match…"}
        </p>
      ) : (
        <>
          <section className="pitch" aria-label="Simulated scoreboard">
            <div className="flex flex-wrap justify-between gap-2 text-xs font-bold uppercase tracking-widest">
              <span>
                {offline ? "Last known score" : m.status} · Simulated T20
              </span>
              <span>
                Cycle {m.matchCycle} · Innings {m.innings}
              </span>
            </div>
            <h2 className="mt-7 text-2xl font-semibold">
              {m.teamA} vs {m.teamB}
            </h2>
            <p className="mt-3">
              {m.battingTeam} batting {m.freeHit ? "· Free hit" : ""}
            </p>
            <div className="numbers" aria-live="polite">
              <strong
                aria-label={
                  m.score.runs + " runs for " + m.score.wickets + " wickets"
                }
              >
                {m.score.runs}/{m.score.wickets}
              </strong>
              <span>
                Overs <b>{m.score.overs}</b>
              </span>
              <span>
                Run rate <b>{m.score.runRate.toFixed(2)}</b>
              </span>
              {m.targetRuns !== null && (
                <span>
                  Target <b>{m.targetRuns}</b>
                </span>
              )}
            </div>
            <div className="roster">
              {[
                ["Striker", m.striker],
                ["Non-striker", m.nonStriker],
                ["Bowler", m.bowler],
              ].map(([title, name]) => (
                <div key={title}>
                  {title}
                  <b>{name}</b>
                </div>
              ))}
            </div>
          </section>
          {m.result && <p className="mt-4">Previous result · {m.result}</p>}
          <section className="feed">
            <h2>Recent deliveries</h2>
            <div className="flex flex-wrap gap-2 py-4">
              {b
                .filter((x) => x.inningsId === m.inningsId)
                .slice(0, 6)
                .reverse()
                .map((x) => (
                  <span key={x.seq} data-mark={label(x)}>
                    {label(x)}
                  </span>
                ))}
              {m.startSequence > m.lastSequence &&
                "Waiting for the first delivery"}
            </div>
            <h2>Ball by ball</h2>
            {!b.length && <p>No deliveries yet.</p>}
            <ol>
              {b.map((x) => (
                <li key={x.seq}>
                  <small>
                    #{x.seq} · C{x.matchCycle} / I{x.innings}
                  </small>
                  <span data-mark={label(x)}>{label(x)}</span>
                  <div>
                    {x.isWicket
                      ? "Bowled"
                      : x.extraType === "NO_BALL"
                        ? "No-ball"
                        : x.extraType
                          ? "Wide"
                          : x.runs === 0
                            ? "Dot ball"
                            : x.runs === 1
                              ? "Single"
                              : x.runs + " runs"}
                    <small>
                      {x.bowlerId} to {x.strikerId}
                    </small>
                  </div>
                  <b>
                    {x.score.runs}/{x.score.wickets}
                    <small>{x.score.overs} ov</small>
                  </b>
                </li>
              ))}
            </ol>
            {m.lastSequence > depth && (
              <button
                className="mt-4 text-lime-300"
                onClick={() => setDepth((d) => d + 24)}
              >
                Show older deliveries
              </button>
            )}
          </section>
        </>
      )}
      <footer className="py-8 text-sm text-slate-300">
        Every Ball. Every Fan. Every Second. · In development
      </footer>
    </main>
  );
}
