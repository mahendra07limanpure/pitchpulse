import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Ball, PrismaClient } from "@prisma/client";
import type { Provider } from "./provider.js";
import type { Config } from "./config.js";

function options(b: Ball) {
  const result = b.isWicket
    ? "bowled"
    : b.extraType === "WIDE"
      ? "wide, one extra"
      : b.extraType
        ? "no-ball, one extra"
        : b.totalRuns === 0
          ? "dot ball"
          : b.totalRuns === 1
            ? "one run"
            : b.totalRuns + " runs";
  return {
    seq: b.seq,
    choices: [
      b.bowlerId + " to " + b.strikerId + ": " + result + ".",
      b.strikerId + " faces " + b.bowlerId + " — " + result + "!",
    ],
  };
}
const batch = z
  .object({
    commentaries: z.array(
      z.object({ seq: z.int(), text: z.string().max(240) }).strict(),
    ),
  })
  .strict();
export function validateLines(rows: Ball[], raw: unknown) {
  const lines = batch.parse(raw).commentaries;
  if (
    lines.length !== rows.length ||
    new Set(lines.map((l) => l.seq)).size !== rows.length
  )
    throw Error("Invalid set");
  return rows.map((b) => {
    const text = lines.find((l) => l.seq === b.seq)?.text;
    if (!text || !options(b).choices.includes(text))
      throw Error("Unverified line");
    return text;
  });
}
export async function processBatch(
  db: PrismaClient,
  env: Config,
  provider: Provider,
  since = new Date(0),
) {
  const lease = randomUUID();
  const rows = await db.$transaction(async (t) => {
    const [{ now }] = await t.$queryRaw<
      { now: Date }[]
    >`SELECT clock_timestamp() AS now`;
    const due = await t.$queryRaw<
      Ball[]
    >`SELECT * FROM "Ball" WHERE "matchId"='demo' AND "createdAt">=${since} AND "commentaryStatus" IN ('PENDING','PROCESSING') AND "commentaryDue"<=clock_timestamp() ORDER BY "commentaryDue",seq LIMIT ${env.AI_BATCH_SIZE} FOR UPDATE SKIP LOCKED`;
    if (
      !due.length ||
      (due.length < env.AI_BATCH_SIZE &&
        now.getTime() - due[0].commentaryDue.getTime() < env.AI_BATCH_WAIT_MS)
    )
      return [];
    const ids = due.map((b) => b.id);
    await t.ball.updateMany({
      where: { id: { in: ids }, commentaryAttempts: { gte: env.AI_ATTEMPTS } },
      data: { commentaryStatus: "FAILED", commentaryLease: null },
    });
    await t.ball.updateMany({
      where: { id: { in: ids }, commentaryAttempts: { lt: env.AI_ATTEMPTS } },
      data: {
        commentaryStatus: "PROCESSING",
        commentaryLease: lease,
        commentaryAttempts: { increment: 1 },
        commentaryDue: new Date(now.getTime() + 60000),
      },
    });
    return due.filter((b) => b.commentaryAttempts < env.AI_ATTEMPTS);
  });
  if (!rows.length) return false;
  try {
    const lines = validateLines(
      rows,
      await provider(
        'Compose one line per delivery by choosing exactly one supplied wording per seq. Vary phrasing. Format {"commentaries":[{"seq":1,"text":"..."}]}.',
        rows.map(options),
        "commentary",
        rows.some((b) => b.commentaryAttempts > 0),
      ),
    );
    await db.$transaction(async (t) => {
      for (const [index, b] of rows.entries()) {
        const done = await t.ball.updateMany({
          where: { id: b.id, commentaryLease: lease },
          data: {
            commentary: lines[index],
            commentaryStatus: "GENERATED",
            commentaryLease: null,
          },
        });
        if (done.count)
          await t.outboxEvent.create({
            data: {
              matchId: b.matchId,
              eventKey: "commentary:" + b.matchId + ":" + b.seq,
              eventType: "commentary",
              payload: {
                type: "commentary",
                matchId: b.matchId,
                ballSeq: b.seq,
                text: lines[index],
              },
            },
          });
      }
    });
  } catch {
    const [{ now }] = await db.$queryRaw<
      { now: Date }[]
    >`SELECT clock_timestamp() AS now`;
    for (const b of rows)
      await db.ball.updateMany({
        where: { id: b.id, commentaryLease: lease },
        data: {
          commentaryStatus:
            b.commentaryAttempts + 1 >= env.AI_ATTEMPTS ? "FAILED" : "PENDING",
          commentaryLease: null,
          commentaryDue: new Date(
            now.getTime() + Math.min(300000, 30000 * 2 ** b.commentaryAttempts),
          ),
        },
      });
    return false;
  }
  return true;
}
