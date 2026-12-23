import type { Innings, PrismaClient } from "@prisma/client";
import type { Provider } from "./provider.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";

export async function facts(db: PrismaClient, i: Innings) {
  const rows = await db.ball.findMany({
    where: { inningsId: i.id },
    select: { batsmanRuns: true, over: true, totalRuns: true },
  });
  const overs = new Map<number, number>();
  for (const b of rows)
    overs.set(b.over, (overs.get(b.over) ?? 0) + b.totalRuns);
  const peak = [...overs].sort(([a, x], [b, y]) => y - x || a - b)[0];
  return [
    i.battingTeam + " finished on " + i.totalRuns + "/" + i.wickets + ".",
    rows.filter((b) => b.batsmanRuns === 4).length +
      " fours and " +
      rows.filter((b) => b.batsmanRuns === 6).length +
      " sixes.",
    "Over " + peak[0] + " yielded " + peak[1] + " runs, the innings high.",
    i.bowlingTeam +
      " bowled " +
      rows.filter((b) => b.totalRuns === 0).length +
      " scoreless deliveries.",
  ];
}
export async function summarize(
  db: PrismaClient,
  attempts: number,
  ai?: Provider,
) {
  const lease = randomUUID();
  const i = await db.$transaction(async (t) => {
    const [row] = await t.$queryRaw<
      Innings[]
    >`SELECT * FROM "Innings" WHERE status='COMPLETE' AND "summaryStatus" IN ('PENDING','PROCESSING') AND "summaryDue"<=clock_timestamp() ORDER BY "completedAt" DESC LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!row) return;
    await t.$executeRaw`UPDATE "Innings" SET "summaryStatus"='PROCESSING',"summaryAttempts"="summaryAttempts"+1,"summaryLease"=${lease},"summaryDue"=clock_timestamp()+interval '60 seconds' WHERE id=${row.id}`;
    return row;
  });
  if (!i) return false;
  const choices = await facts(db, i);
  let highlights = choices.slice(0, 3),
    source = "STANDARD";
  if (ai && i.summaryAttempts < attempts) {
    try {
      const result = z
        .strictObject({ highlights: z.array(z.string()).length(3) })
        .parse(
          await ai(
            "Rank exactly three different supplied highlights verbatim. Include the final score.",
            { choices },
            "summary",
            i.summaryAttempts > 0,
          ),
        );
      if (
        new Set(result.highlights).size !== 3 ||
        !result.highlights.includes(choices[0]) ||
        !result.highlights.every((x) => choices.includes(x))
      )
        throw Error();
      highlights = result.highlights;
      source = "AI";
    } catch {
      if (i.summaryAttempts + 1 < attempts) {
        await db.$executeRaw`UPDATE "Innings" SET "summaryStatus"='PENDING',"summaryLease"=NULL,"summaryDue"=clock_timestamp()+interval '60 seconds' WHERE id=${i.id} AND "summaryLease"=${lease}`;
        return false;
      }
    }
  }
  await db.$transaction(async (t) => {
    const changed = await t.innings.updateMany({
      where: { id: i.id, summaryLease: lease },
      data: { summaryStatus: source, summaryLease: null, highlights },
    });
    if (changed.count)
      await t.outboxEvent.create({
        data: {
          matchId: i.matchId,
          eventKey: "summary:" + i.id,
          eventType: "innings_summary",
          payload: {
            type: "innings_summary",
            matchId: i.matchId,
            inningsId: i.id,
            innings: i.inningsNumber,
            matchCycle: i.matchCycle,
            source,
            highlights,
          },
        },
      });
  });
  return true;
}
