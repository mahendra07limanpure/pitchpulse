import { expect, test } from "vitest";
import type { Innings } from "@prisma/client";
import {
  score,
  play,
  seeded,
  draw,
  defaults,
  weights,
  type Outcome,
} from "../../apps/api/src/cricket";
const bat = Array.from({ length: 11 }, (_, i) => "p" + i);
const bowl = ["a", "b", "c", "d", "e"];
const initial = {
  totalRuns: 0,
  wickets: 0,
  legalBalls: 0,
  strikerId: "p0",
  nonStrikerId: "p1",
  currentBowlerId: "a",
  targetRuns: null,
  battingTeam: "A",
  bowlingTeam: "B",
  freeHit: false,
} as Innings;
function run(outcome: Outcome, changes: Partial<Innings> = {}) {
  return play({ ...initial, ...changes }, outcome, bat, bowl);
}
test.each([0, 1, 2, 3, 4, 6] as const)("bat runs %i", (n) => {
  const r = run(n);
  expect(r.ball).toMatchObject({ batsmanRuns: n, extraRuns: 0, isLegal: true });
  expect(r.state).toMatchObject({
    totalRuns: n,
    legalBalls: 1,
    strikerId: bat[n % 2],
  });
  expect(run(n, { legalBalls: 5 }).state.strikerId).toBe(bat[1 - (n % 2)]);
});
test("extras and free hit survive a wide, suppress bowled then clear", () => {
  const nb = run("NB");
  expect(nb.ball).toMatchObject({
    isLegal: false,
    totalRuns: 1,
    batsmanRuns: 0,
    extraRuns: 1,
  });
  const wide = run("WD", nb.state);
  expect(wide.state).toMatchObject({
    freeHit: true,
    totalRuns: 2,
    legalBalls: 0,
  });
  const free = run("W", wide.state);
  expect(free.state).toMatchObject({
    freeHit: false,
    wickets: 0,
    legalBalls: 1,
  });
  expect(run("W", free.state).state).toMatchObject({
    wickets: 1,
    strikerId: "p2",
  });
  expect(run("W", { legalBalls: 5 }).state.nonStrikerId).toBe("p2");
  expect(run("W", { wickets: 9 }).ended).toBe(true);
});
test("20 overs rotate five bowlers without exceeding four overs each", () => {
  let state = initial;
  const counts = new Map<string, number>();
  for (let n = 1; n <= 120; n++) {
    const r = run(0, state);
    expect(r.ended).toBe(n === 120);
    expect(r.ball.bowlerId).toBe(bowl[Math.floor((n - 1) / 6) % 5]);
    counts.set(r.ball.bowlerId, (counts.get(r.ball.bowlerId) ?? 0) + 1);
    state = { ...state, ...r.state };
  }
  expect([...counts.values()]).toEqual([24, 24, 24, 24, 24]);
});
test("notation and run rate", () => {
  expect([6, 11, 12, 17].map((n) => score(1, 0, n).overs)).toEqual([
    "1.0",
    "1.5",
    "2.0",
    "2.5",
  ]);
  expect(score(4, 0, 0).runRate).toBe(0);
  expect(score(17, 0, 12).runRate).toBe(8.5);
});
test("chase, tie, runs and wickets", () => {
  const end = { targetRuns: 10, totalRuns: 9, legalBalls: 119 };
  expect(run(0, end).result).toBe("Match tied");
  expect(run(3, end).state.totalRuns).toBe(10);
  expect(run(6, end).state.totalRuns).toBe(15);
  expect(run("WD", end).result).toContain("10 wicket");
  expect(run(0, { ...end, totalRuns: 4 }).result).toContain("5 run");
});
test("validated deterministic distribution", () => {
  const generate = (rng: () => number) =>
    Array.from({ length: 100 }, () => draw(defaults, rng));
  expect(generate(seeded(45))).toEqual(generate(seeded(45)));
  expect(generate(seeded(45))).not.toEqual(generate(seeded(42)));
  expect(() => weights.parse(defaults.map(() => 0))).toThrow();
  expect(() => weights.parse([0, 0, 0, 0, 0, 0, 0, 1, 0])).toThrow();
});
