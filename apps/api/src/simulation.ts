import type { PrismaClient, Ball } from "@prisma/client";
import { ballSchema, eventSchema } from "@pitchpulse/shared";
import type { Config } from "./config.js";
import { play, draw } from "./cricket.js";
const teams = ["India", "Australia"];
const lineup = (team: string) =>
  Array.from({ length: 11 }, (_, i) => team + "-" + (i + 1));
const players = teams.flatMap((team) =>
  lineup(team).map((id, index) => ({
    id,
    name: team.slice(0, 3).toUpperCase() + " Player " + (index + 1),
    team,
    battingOrder: index + 1,
    role: index >= 6 ? "BOWLER" : "BATTER",
  })),
);
function opening(
  matchCycle: number,
  inningsNumber: number,
  startSequence: number,
  targetRuns: number | null,
) {
  const battingTeam = teams[inningsNumber - 1],
    bowlingTeam = teams[2 - inningsNumber];
  return {
    matchCycle,
    inningsNumber,
    startSequence,
    targetRuns,
    battingTeam,
    bowlingTeam,
    strikerId: lineup(battingTeam)[0],
    nonStrikerId: lineup(battingTeam)[1],
    currentBowlerId: lineup(bowlingTeam)[6],
  };
}
export async function initialize(db: PrismaClient) {
  await db.$transaction(async (t) => {
    await t.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(290712)`;
    if (await t.match.findUnique({ where: { id: "demo" } })) return;
    await t.match.create({
      data: {
        id: "demo",
        name: "India vs Australia · Simulated T20",
        teamA: teams[0],
        teamB: teams[1],
        players: { create: players },
        innings: { create: opening(1, 1, 1, null) },
      },
    });
  });
}
export const view = (b: Ball) =>
  ballSchema.parse({
    ...b,
    isSimulated: true,
    innings: b.inningsNumber,
    runs: b.totalRuns,
  });
export async function deliver(
  db: PrismaClient,
  env: Config,
  id: string,
  random = Math.random,
) {
  return db.$transaction(async (t) => {
    const rows = await t.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Match" WHERE id=${id} FOR UPDATE`;
    if (!rows.length) return { status: 404 as const, wait: 1000 };
    const m = await t.match.findUniqueOrThrow({ where: { id } });
    const [{ now }] = await t.$queryRaw<
      { now: Date }[]
    >`SELECT clock_timestamp() AS now`;
    const wait = m.nextDeliveryAt.getTime() - now.getTime();
    if (wait > 0) return { status: 409 as const, wait };
    const i = await t.innings.findUniqueOrThrow({
      where: {
        matchId_matchCycle_inningsNumber: {
          matchId: id,
          matchCycle: m.currentMatchCycle,
          inningsNumber: m.currentInnings,
        },
      },
    });
    const seq = m.lastSequence + 1;
    const { ball, state, ended, result } = play(
      i,
      draw(env.SIMULATOR_WEIGHTS, random),
      lineup(i.battingTeam),
      lineup(i.bowlingTeam).slice(6),
    );
    const saved = await t.ball.create({
      data: {
        ...ball,
        matchId: id,
        inningsId: i.id,
        inningsNumber: i.inningsNumber,
        matchCycle: i.matchCycle,
        seq,
        createdAt: now,
      },
    });
    await t.innings.update({
      where: { id: i.id },
      data: {
        ...state,
        ...(ended
          ? { status: "COMPLETE", endSequence: seq, completedAt: now }
          : {}),
      },
    });
    const cycle = i.matchCycle + Number(result !== null);
    const innings = ended ? (result ? 1 : 2) : i.inningsNumber;
    if (ended)
      await t.innings.create({
        data: {
          matchId: id,
          ...opening(
            cycle,
            innings,
            seq + 1,
            result ? null : state.totalRuns + 1,
          ),
        },
      });
    const interval = env.SIMULATOR_INTERVAL_MS;
    const next = new Date(
      Math.max(
        m.nextDeliveryAt.getTime() + interval,
        now.getTime() + interval - 50,
      ),
    );
    await t.match.update({
      where: { id },
      data: {
        currentMatchCycle: cycle,
        currentInnings: innings,
        lastSequence: seq,
        lastDeliveryAt: now,
        nextDeliveryAt: next,
        result: result ?? m.result,
      },
    });
    const delivery = view(saved);
    await t.outboxEvent.create({
      data: {
        matchId: id,
        seq,
        eventKey: "ball:" + id + ":" + seq,
        eventType: "ball",
        payload: eventSchema.parse({ ...delivery, type: "ball" }),
      },
    });
    return {
      status: 200 as const,
      wait: next.getTime() - now.getTime(),
      ball: delivery,
    };
  });
}
export function schedule(
  db: PrismaClient,
  env: Config,
  log: import("pino").Logger,
  measured?: (seq: number, ms: number) => void,
) {
  let stopped = false,
    timer: NodeJS.Timeout,
    active: Promise<void>;
  async function tick() {
    const start = performance.now();
    let wait = 1000;
    try {
      const r = await deliver(db, env, env.SIMULATOR_MATCH_ID);
      const ms = performance.now() - start;
      wait = r.status === 200 ? r.wait - ms : r.wait;
      if (r.status === 200) {
        measured?.(r.ball.seq, ms);
        log.info({ seq: r.ball.seq, ms }, "Delivery committed");
      }
    } catch {
      log.error("Simulator transaction failed");
    }
    if (!stopped)
      timer = setTimeout(
        () => {
          active = tick();
        },
        Math.max(10, wait),
      );
  }
  active = tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await active;
  };
}
