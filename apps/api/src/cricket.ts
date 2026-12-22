import { z } from "zod";
import type { Innings } from "@prisma/client";
export const outcomes = [0, 1, 2, 3, 4, 6, "W", "WD", "NB"] as const;
export type Outcome = (typeof outcomes)[number];
export const weights = z
  .array(z.number().finite().min(0).max(1))
  .length(outcomes.length)
  .refine(
    (w) =>
      Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-8 &&
      w.slice(0, 7).some(Boolean),
  );
export const defaults = [
  0.29, 0.32, 0.11, 0.01, 0.12, 0.06, 0.05, 0.025, 0.015,
];
export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function draw(w: number[], random = Math.random): Outcome {
  let r = random();
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return outcomes[i];
  }
  return 0;
}
export function score(totalRuns: number, wickets: number, legalBalls: number) {
  return {
    runs: totalRuns,
    wickets,
    legalBalls,
    overs: Math.floor(legalBalls / 6) + "." + (legalBalls % 6),
    runRate: legalBalls ? Number(((totalRuns * 6) / legalBalls).toFixed(2)) : 0,
  };
}
export function play(
  i: Innings,
  outcome: Outcome,
  batters: string[],
  bowlers: string[],
) {
  const over = Math.floor(i.legalBalls / 6) + 1;
  const ballNumber = (i.legalBalls % 6) + 1;
  const extraType =
    outcome === "WD" ? "WIDE" : outcome === "NB" ? "NO_BALL" : null;
  const isLegal = !extraType;
  const isWicket = outcome === "W" && !i.freeHit;
  // Stop completed running runs on reaching the target. Boundaries count in full.
  const batsmanRuns =
    typeof outcome !== "number"
      ? 0
      : outcome < 4 && i.targetRuns
        ? Math.min(outcome, i.targetRuns - i.totalRuns)
        : outcome;
  const extraRuns = Number(!isLegal);
  const runs = batsmanRuns + extraRuns;
  const totalRuns = i.totalRuns + runs;
  const wickets = i.wickets + Number(isWicket);
  const legalBalls = i.legalBalls + Number(isLegal);
  const won = i.targetRuns !== null && totalRuns >= i.targetRuns;
  const ended = won || wickets === 10 || legalBalls === 120;
  let { strikerId, nonStrikerId, currentBowlerId } = i;
  if (!ended) {
    if (isWicket) strikerId = batters[wickets + 1];
    const change = isLegal && ballNumber === 6;
    if (Boolean(batsmanRuns % 2) !== change)
      [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
    if (change) currentBowlerId = bowlers[over % 5];
  }
  const result =
    ended && i.targetRuns !== null
      ? won
        ? i.battingTeam + " won by " + (10 - wickets) + " wicket(s)"
        : totalRuns === i.targetRuns - 1
          ? "Match tied"
          : i.bowlingTeam +
            " won by " +
            (i.targetRuns - 1 - totalRuns) +
            " run(s)"
      : null;
  return {
    ended,
    result,
    state: {
      totalRuns,
      wickets,
      legalBalls,
      strikerId,
      nonStrikerId,
      currentBowlerId,
      freeHit: outcome === "NB" || (!isLegal && i.freeHit),
    },
    ball: {
      over,
      ballNumber,
      strikerId: i.strikerId,
      nonStrikerId: i.nonStrikerId,
      bowlerId: i.currentBowlerId,
      batsmanRuns,
      extraRuns,
      totalRuns: runs,
      extraType,
      isLegal,
      isWicket,
      dismissedPlayerId: isWicket ? i.strikerId : null,
      dismissalType: isWicket ? "BOWLED" : null,
      score: score(totalRuns, wickets, legalBalls),
    },
  };
}
