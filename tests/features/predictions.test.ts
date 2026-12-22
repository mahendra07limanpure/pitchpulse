import { test, expect } from "vitest";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { initialize, deliver } from "../../apps/api/src/simulation";
import { points, settle } from "../../apps/api/src/predictions";
import { createApp, createLogger } from "../../apps/api/src/app";
import { matchRouter } from "../../apps/api/src/matches";
import { authRouter } from "../../apps/api/src/auth";
import request from "supertest";
import { randomUUID } from "node:crypto";
test("prediction races, first extras, idempotent settlement and void", async () => {
  const env = config(process.env),
    s = storage(env),
    db = s.db;
  if (!env.DATABASE_URL.includes("test_")) throw Error();
  try {
    await s.probe();
    await initialize(db);
    const api = request(
      createApp(
        [],
        createLogger(),
        await authRouter(env, s),
        matchRouter(env, db),
      ),
    );
    const path = "/api/matches/demo/";
    const register = async (name: string) =>
      (
        await api
          .post("/api/auth/signup")
          .send({ name, email: name + "@example.org", password: randomUUID() })
          .expect(201)
      ).body.token;
    const token = await register("Test"),
      other = await register("Other");
    const pick = (over = 1, bucket = "6-10", who = token, matchCycle = 1) =>
      api
        .post(path + "predictions")
        .set("Authorization", "Bearer " + who)
        .send({ over, bucket, innings: 1, matchCycle });
    await api.post(path + "predictions").expect(401);
    await pick(1, "bad").expect(400);
    await pick(1, "11+", token, 2).expect(409);
    expect(
      (await Promise.all([pick(), pick()])).map((x) => x.status).sort(),
    ).toEqual([201, 409]);
    const ball = async (n: number) => {
      await db.match.update({
        where: { id: "demo" },
        data: { nextDeliveryAt: new Date(0) },
      });
      await deliver(db, env, "demo", () => n);
    };
    await ball(0.97);
    await pick(1, "0-5", other).expect(409);
    expect((await db.prediction.findFirstOrThrow()).status).toBe("LOCKED");
    await pick(2).expect(201);
    for (let j = 0; j < 6; j++) await ball(0.4);
    const i = await db.innings.findFirstOrThrow();
    await db.$transaction((t) => settle(t, i, 1, true, false));
    expect(await db.prediction.findFirst({ where: { over: 1 } })).toMatchObject(
      { points: 10, actualRuns: 7, status: "SCORED" },
    );
    expect(
      (await api.get(path + "leaderboard")).body.leaderboard[0],
    ).toMatchObject({ rank: 1, points: 10 });
    expect([points("0-5", 8), points("11+", 3)]).toEqual([3, 0]);
    const race = await Promise.all([pick(2, "11+", other), ball(0.99)]);
    expect([201, 409]).toContain(race[0].status);
    expect(
      await db.prediction.count({ where: { over: 2, status: "SUBMITTED" } }),
    ).toBe(0);
    await db.$transaction((t) => settle(t, i, 2, false, true));
    expect(
      (await db.prediction.findFirstOrThrow({ where: { over: 2 } })).status,
    ).toBe("VOID");
  } finally {
    await s.close();
  }
}, 20000);
