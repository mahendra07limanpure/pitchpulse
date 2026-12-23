"use client";
import { Controls } from "./controls";
import { Summaries } from "./summary";
import { Chat } from "./chat";
import { Ask, useLines } from "./ask";
import { Predictions } from "./predictions";
import { useState } from "react";
import type { Delivery } from "@pitchpulse/shared";
import { SessionNav } from "./session-nav";
import { useMatch } from "./use-match";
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
  const [pending, coverage] = useState(false);
  const [depth, setDepth] = useState(24);
  const { data, status } = useMatch(depth);
  const lines = useLines(status);
  const offline = status === "Offline" || status === "Reconnecting";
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
        <span
          role="status"
          className="link-status"
          data-live={status === "Live"}
        >
          WebSocket · {status}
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
          <section
            key={m.inningsId}
            className="pitch"
            aria-label="Simulated scoreboard"
          >
            <div className="flex flex-wrap justify-between gap-2 text-xs font-bold uppercase tracking-widest">
              <span>
                {status === "Live" ? m.status : "Last known score"} · Simulated
                T20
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
                <>
                  <span>
                    Target <b>{m.targetRuns}</b>
                  </span>
                  <span>
                    Required rate{" "}
                    <b>
                      {m.score.legalBalls < 120
                        ? (
                            (Math.max(0, m.targetRuns - m.score.runs) * 6) /
                            (120 - m.score.legalBalls)
                          ).toFixed(2)
                        : "–"}
                    </b>
                  </span>
                </>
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
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Legal deliveries"
              aria-valuenow={m.score.legalBalls}
              aria-valuemax={120}
            >
              <div style={{ width: m.score.legalBalls / 1.2 + "%" }} />
            </div>
            <p className="text-sm text-slate-300">
              {120 - m.score.legalBalls} balls left · {10 - m.score.wickets}{" "}
              wickets in hand
            </p>
          </section>
          {m.result && (
            <p role="status" className="mt-4">
              Previous result · {m.result}
            </p>
          )}
          <div className="dashboard">
            <aside aria-label="Fan zone">
              <Predictions match={m} status={status} />
              <Ask />
              <Chat status={status} />
              <Summaries status={status} />
            </aside>
            <div>
              <Controls onCoverage={coverage} />
              <section className="feed" aria-label="Delivery history">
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
                    <li key={x.seq} data-kind={label(x)} data-seq={x.seq}>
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
                          {lines[x.seq] || x.commentary
                            ? "AI · " + (lines[x.seq] || x.commentary)
                            : (pending && x.seq === m.lastSequence
                                ? "Standard · AI pending · "
                                : "Standard · ") +
                              x.bowlerId +
                              " to " +
                              x.strikerId}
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
            </div>
          </div>
        </>
      )}
      <footer className="py-8 text-sm text-slate-300">
        Every Ball. Every Fan. Every Second. · In development
      </footer>
    </main>
  );
}
