import { Router } from "express";
import type { Prisma, PrismaClient, Innings } from "@prisma/client";
import { buckets, predictionInput } from "@pitchpulse/shared";
import { authenticate } from "./auth.js";
import type { Config } from "./config.js";
import { duplicate } from "./accounts.js";
export function points(bucket: string, runs: number) {
  return [10, 3, 0][
    Math.abs(
      buckets.findIndex((x) => x === bucket) -
        (runs <= 5 ? 0 : runs <= 10 ? 1 : 2),
    )
  ];
}
async function board(
  t: Prisma.TransactionClient,
  matchId: string,
  matchCycle: number,
) {
  const rows = await t.prediction.groupBy({
    by: ["userId"],
    where: { matchId, matchCycle, status: "SCORED" },
    _sum: { points: true },
    _count: true,
    orderBy: [{ _sum: { points: "desc" } }, { userId: "asc" }],
  });
  const users = await t.user.findMany({
    where: { id: { in: rows.map((x) => x.userId) } },
    select: { id: true, name: true },
  });
  const names = new Map(users.map((x) => [x.id, x.name]));
  const hits = await t.prediction.groupBy({
    by: ["userId"],
    where: { matchId, matchCycle, status: "SCORED", points: 10 },
    _count: true,
  });
  const exact = new Map(hits.map((x) => [x.userId, x._count]));
  return rows.map(({ userId, _sum, _count }, n) => ({
    rank: n + 1,
    userId,
    name: names.get(userId)!,
    points: _sum.points ?? 0,
    accuracy: Math.round((100 * (exact.get(userId) ?? 0)) / _count),
  }));
}
export async function settle(
  t: Prisma.TransactionClient,
  i: Innings,
  over: number,
  complete: boolean,
  ended: boolean,
) {
  const where = { inningsId: i.id, over };
  await t.prediction.updateMany({
    where: { ...where, status: "SUBMITTED" },
    data: { status: "LOCKED" },
  });
  if (complete) {
    const total =
      (await t.ball.aggregate({ where, _sum: { totalRuns: true } }))._sum
        .totalRuns ?? 0;
    let changed = 0;
    for (const bucket of buckets)
      changed += (
        await t.prediction.updateMany({
          where: { ...where, bucket, status: "LOCKED" },
          data: {
            status: "SCORED",
            points: points(bucket, total),
            actualRuns: total,
            scoredAt: new Date(),
          },
        })
      ).count;
    if (changed) {
      const { matchId, matchCycle } = i;
      await t.outboxEvent.create({
        data: {
          eventType: "leaderboard",
          eventKey: "leaderboard:" + i.id + ":" + over,
          matchId,
          payload: {
            type: "leaderboard",
            matchId,
            matchCycle,
            leaderboard: await board(t, matchId, matchCycle),
          },
        },
      });
    }
  }
  if (ended)
    await t.prediction.updateMany({
      where: { inningsId: i.id, status: { in: ["LOCKED", "SUBMITTED"] } },
      data: { status: "VOID" },
    });
}
async function eligible(t: Prisma.TransactionClient, id: string) {
  const i = await t.innings.findFirst({
    where: { matchId: id, status: "LIVE" },
  });
  if (!i) return;
  const last = await t.ball.findFirst({
    where: { inningsId: i.id },
    orderBy: { seq: "desc" },
  });
  const over = (last?.over ?? 0) + 1;
  return {
    innings: i.inningsNumber,
    inningsId: i.id,
    matchCycle: i.matchCycle,
    over: over <= 20 ? over : null,
    remaining:
      over === 1
        ? 0
        : 6 -
          (i.legalBalls % 6) -
          (last?.isLegal && i.legalBalls % 6 === 0 ? 6 : 0),
  };
}
export function predictions(env: Config, db: PrismaClient) {
  const r = Router(),
    auth = authenticate(env, db);
  r.post("/:id/predictions", auth, async (req, res) => {
    const matchId = String(req.params.id),
      p = predictionInput.safeParse(req.body);
    if (!p.success) {
      res.status(400).json({ error: { message: "Invalid prediction." } });
      return;
    }
    const { innings, over, bucket, matchCycle } = p.data;
    try {
      const result = await db.$transaction(async (t) => {
        await t.$queryRaw`SELECT id FROM "Match" WHERE id=${matchId} FOR UPDATE`;
        const e = await eligible(t, matchId);
        if (!e) return 404;
        if (
          e.innings !== innings ||
          e.over !== over ||
          (matchCycle !== undefined && e.matchCycle !== matchCycle)
        )
          return 409;
        return t.prediction.create({
          data: {
            matchId,
            userId: res.locals.user.id,
            inningsId: e.inningsId,
            matchCycle: e.matchCycle,
            over,
            bucket,
          },
        });
      });
      if (typeof result === "number")
        res
          .status(result)
          .json({
            error: {
              message:
                result === 404 ? "Unknown match" : "Over closed or stale.",
            },
          });
      else res.status(201).json({ prediction: result });
    } catch (e) {
      if (!duplicate(e)) throw e;
      res.status(409).json({ error: { message: "Already predicted." } });
    }
  });
  for (const personal of [false, true]) {
    r.get(
      personal ? "/:id/predictions/me" : "/:id/leaderboard",
      ...(personal ? [auth] : []),
      async (req, res) => {
        const id = String(req.params.id);
        const data = await db.$transaction(
          async (t) => {
            const e = await eligible(t, id);
            if (!e) return null;
            if (!personal)
              return { ...e, leaderboard: await board(t, id, e.matchCycle) };
            return {
              ...e,
              predictions: await t.prediction.findMany({
                where: { matchId: id, userId: res.locals.user.id },
                orderBy: { createdAt: "desc" },
                take: 5,
              }),
            };
          },
          { isolationLevel: "RepeatableRead" },
        );
        if (!data)
          res.status(404).json({ error: { message: "Unknown match" } });
        else res.json(data);
      },
    );
  }
  return r;
}
