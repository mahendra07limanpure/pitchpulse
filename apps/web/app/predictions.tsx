"use client";
import { useState, useEffect } from "react";
import { buckets, type Ranking, type MatchView } from "@pitchpulse/shared";
type PickRow = {
  over: number;
  inningsId: string;
  points: number;
  bucket: string;
  status: string;
  userId: string;
};
type Board = {
  over: number | null;
  inningsId: string;
  remaining: number;
  leaderboard: Ranking[];
};
export function Predictions({
  match,
  status,
}: {
  match: MatchView;
  status: string;
}) {
  const [board, set] = useState<Board>(),
    [mine, user] = useState<PickRow[]>(),
    [id, identity] = useState(""),
    [notice, say] = useState(""),
    [busy, wait] = useState(false),
    [rev, refresh] = useState(0);
  const legal = match.score.legalBalls;
  const phase = match.lastSequence >= match.startSequence && legal % 6 === 0;
  useEffect(() => {
    let alive = true;
    const update = (e: Event) => {
      if ((e as CustomEvent).detail.type === "leaderboard")
        refresh((x) => x + 1);
    };
    window.addEventListener("pitch-update", update);
    Promise.all(
      ["leaderboard", "mine", "me"].map(async (path) => {
        const r = await fetch("/session/" + path, { cache: "no-store" });
        if (!r.ok && r.status !== 401) throw Error();
        return r.json();
      }),
    )
      .then(([b, p, u]) => {
        if (alive) {
          set(b);
          user(p.predictions);
          identity(u.user?.id ?? "");
        }
      })
      .catch(() => {
        if (alive) say("Rankings unavailable.");
      });
    return () => {
      alive = false;
      window.removeEventListener("pitch-update", update);
    };
  }, [match.inningsId, legal, phase, status, rev]);
  const pick = mine?.find(
    (p) => p.inningsId === board?.inningsId && p.over === board?.over,
  );
  const last = mine?.find((p) => ["VOID", "SCORED"].includes(p.status));
  async function submit(bucket: string) {
    wait(true);
    try {
      const r = await fetch("/session/predictions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bucket,
          over: board?.over,
          innings: match.innings,
          matchCycle: match.matchCycle,
        }),
      });
      const body = await r.json();
      say(
        r.ok
          ? "Saved for over " + body.prediction.over
          : (body.error?.message ?? "Log in again."),
      );
      refresh((x) => x + 1);
    } catch {
      say("Submission unavailable.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="feed panels">
      <div>
        <h2>Predict the over</h2>
        <p>
          {board?.over
            ? "Over " +
              board.over +
              " · " +
              board.remaining +
              " legal balls until lock"
            : "Predictions closed"}
        </p>
        <p>
          {pick
            ? "Locked in · " + pick.bucket
            : board?.over
              ? "Open · choose runs"
              : "Locked"}
        </p>
        <div className="choices" role="group" aria-label="Over run prediction">
          {buckets.map((b) => (
            <button
              key={b}
              aria-pressed={pick?.bucket === b}
              disabled={
                !id ||
                !!pick ||
                !board?.over ||
                board.inningsId !== match.inningsId ||
                busy ||
                status !== "Live"
              }
              onClick={() => submit(b)}
            >
              {b}
            </button>
          ))}
        </div>
        {!id && <a href="/login">Log in to predict</a>}
        <p role="status">{notice}</p>
        {last && (
          <p>
            Over {last.over} · {last.bucket} · {last.status} · +{last.points}{" "}
            pts
          </p>
        )}
      </div>
      <div>
        <h2>Leaderboard</h2>
        {board?.leaderboard.find((row) => row.userId === id) && (
          <p className="text-lime-300">
            Your rank · #
            {board.leaderboard.find((row) => row.userId === id)?.rank}
          </p>
        )}
        {board?.leaderboard.length ? (
          board.leaderboard.map((row) => (
            <p
              key={row.userId}
              data-rank={row.rank}
              className={id === row.userId ? "text-lime-300" : ""}
            >
              #{row.rank} {row.name} {id === row.userId ? "(you)" : ""} ·{" "}
              {row.points} pts · {row.accuracy}%
            </p>
          ))
        ) : (
          <p>No scores yet</p>
        )}
      </div>
    </section>
  );
}
