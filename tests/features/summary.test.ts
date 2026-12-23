import { test, expect } from "vitest";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { initialize, deliver } from "../../apps/api/src/simulation";
import { summarize } from "../../apps/api/src/summary";
import { matchRouter } from "../../apps/api/src/matches";
import { createApp, createLogger } from "../../apps/api/src/app";
import { summarySchema } from "@pitchpulse/shared";
import request from "supertest";
test("completed innings job survives lease loss, accepts three grounded highlights once and falls back safely", async () => {
  const env = config(process.env);
  if (!env.DATABASE_URL.includes("test_")) throw Error();
  const s = storage(env),
    db = s.db;
  try {
    await s.probe();
    await initialize(db);
    const finish = async () => {
      for (let n = 0; n < 10; n++) {
        await db.match.update({
          where: { id: "demo" },
          data: { nextDeliveryAt: new Date(0) },
        });
        await deliver(db, env, "demo", () => 0.94);
      }
    };
    await finish();
    const row = await db.innings.findFirstOrThrow({
      where: { status: "COMPLETE" },
    });
    expect(row.summaryStatus).toBe("PENDING");
    await db.innings.update({
      where: { id: row.id },
      data: {
        summaryStatus: "PROCESSING",
        summaryLease: "lost",
        summaryDue: new Date(0),
      },
    });
    let calls = 0;
    const run = () =>
      summarize(db, 3, async (_, input) => {
        calls++;
        return {
          highlights: (input as { choices: string[] }).choices.slice(0, 3),
        };
      });
    await Promise.all([run(), run()]);
    expect(calls).toBe(1);
    const event = await db.outboxEvent.findFirstOrThrow({
      where: { eventType: "innings_summary" },
    });
    const data = summarySchema.parse(event.payload);
    expect(data.highlights[0]).toContain("0/10");
    expect(data.source).toBe("AI");
    await finish();
    await summarize(db, 1, async () => ({
      highlights: ["fiction", "fiction", "fiction"],
    }));
    const api = request(
      createApp([], createLogger(), undefined, matchRouter(env, db)),
    );
    const path = "/api/matches/demo/summaries";
    expect((await api.get(path)).body.summaries[0].source).toBe("STANDARD");
    expect(
      (await api.get(path + "?inningsId=" + row.id)).body.summaries,
    ).toEqual([data]);
    expect(await run()).toBe(false);
  } finally {
    await s.close();
  }
}, 20000);
