import { test, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { createApp, createLogger } from "../../apps/api/src/app";
import { authRouter } from "../../apps/api/src/auth";
import { matchRouter } from "../../apps/api/src/matches";
import { initialize, deliver } from "../../apps/api/src/simulation";
import { dispatcher } from "../../apps/api/src/outbox";
import { provision } from "../../apps/api/src/accounts";
const env = {
  ...config(process.env),
  SIMULATOR_WEIGHTS: [0, 0, 0, 0, 0, 0, 1, 0, 0],
};
if (!/test_[a-f0-9]{16}$/.test(env.DATABASE_URL) || env.NODE_ENV !== "test")
  throw Error("Run npm test");
const a = storage(env),
  b = storage(env),
  db = a.db,
  log = createLogger({ write() {} });
const api = request(
  createApp([], log, await authRouter(env, a), matchRouter(env, db)),
);
const path = "/api/matches/demo";
const history = path + "/balls?since=";
const post = (token: string) =>
  api.post(path + "/simulate").set("Authorization", "Bearer " + token);
const due = () =>
  db.match.update({
    where: { id: "demo" },
    data: { nextDeliveryAt: new Date(0) },
  });
const snapshot = () => db.match.findUniqueOrThrow({ where: { id: "demo" } });
let admin: string;
beforeAll(async () => {
  await a.probe();
  await Promise.all([initialize(db), initialize(b.db)]);
  const email = "official@example.org",
    password = randomUUID();
  await provision(db, { ADMIN_EMAIL: email, ADMIN_PASSWORD: password });
  admin = (
    await api.post("/api/auth/login").send({ email, password }).expect(200)
  ).body.token;
});
afterAll(async () => {
  await a.close();
  await b.close();
});
test("idempotent startup and protected admin endpoint", async () => {
  expect(await db.player.count()).toBe(22);
  expect(await db.match.count()).toBe(1);
  await api.post(path + "/simulate").expect(401);
  await post("bad").expect(401);
  const fan = await api
    .post("/api/auth/signup")
    .send({ name: "Test", email: "viewer@example.org", password: randomUUID() })
    .expect(201);
  await post(fan.body.token).expect(403);
  await api
    .post("/api/matches/absent/simulate")
    .set("Authorization", "Bearer " + admin)
    .expect(404);
  const r = await post(admin).expect(200);
  expect(r.body.ball).toMatchObject({
    seq: 1,
    isWicket: true,
    score: { wickets: 1 },
  });
  await post(admin).expect(409);
  expect(
    (await api.get("/api/matches").expect(200)).body.matches[0],
  ).toMatchObject({
    id: "demo",
    lastSequence: 1,
    isSimulated: true,
    score: r.body.ball.score,
  });
});
test("two independent writers and administrator share one deadline", async () => {
  await due();
  const rs = await Promise.all([
    deliver(db, env, "demo"),
    deliver(b.db, env, "demo"),
    post(admin),
    post(admin),
  ]);
  expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
  expect((await snapshot()).lastSequence).toBe(2);
  const restart = storage(env);
  try {
    await initialize(restart.db);
    expect((await restart.db.match.findFirstOrThrow()).lastSequence).toBe(2);
  } finally {
    await restart.close();
  }
});
test("ten wickets, target, tie, automatic loop, full ordered history and outbox", async () => {
  for (let seq = 3; seq <= 21; seq++) {
    await due();
    expect((await deliver(db, env, "demo")).status).toBe(200);
    if (seq === 10)
      expect((await api.get("/api/matches")).body.matches[0]).toMatchObject({
        innings: 2,
        targetRuns: 1,
      });
  }
  expect(await snapshot()).toMatchObject({
    currentMatchCycle: 2,
    lastSequence: 21,
    result: "Match tied",
  });
  expect(await db.innings.count({ where: { status: "COMPLETE" } })).toBe(2);
  const res = await api.get(history + "0").expect(200);
  expect(Object.keys(res.body)).toEqual(["balls"]);
  expect(res.body.balls.map((x: { seq: number }) => x.seq)).toEqual(
    Array.from({ length: 21 }, (_, i) => i + 1),
  );
  expect(res.body.balls[20].matchCycle).toBe(2);
  expect((await api.get(history + "19")).body.balls).toHaveLength(2);
  expect((await api.get(history + "21")).body).toEqual({ balls: [] });
  for (const bad of ["-1", "1.5", "x", "", "1&since=2"])
    await api.get(history + bad).expect(400);
  await api.get("/api/matches/unknown/balls?since=0").expect(404);
  expect(await db.outboxEvent.count({ where: { status: "PENDING" } })).toBe(21);
  const { id, ...ball } = await db.ball.findFirstOrThrow();
  expect(id).toBeTruthy();
  await expect(
    db.ball.create({ data: { ...ball, score: {} } }),
  ).rejects.toMatchObject({ code: "P2002" });
});
test("event key collision rolls back ball and both aggregates", async () => {
  await db.outboxEvent.create({
    data: {
      eventKey: "ball:demo:22",
      seq: 22,
      payload: {},
      matchId: "demo",
      eventType: "ball",
    },
  });
  await due();
  const before = await snapshot();
  await expect(deliver(db, env, "demo")).rejects.toMatchObject({
    code: "P2002",
  });
  expect(await snapshot()).toEqual(before);
  expect(await db.ball.count()).toBe(21);
  expect(
    (await db.innings.findFirstOrThrow({ where: { status: "LIVE" } })).wickets,
  ).toBe(1);
});
test("retry, lost acknowledgement, lease recovery and stable identity", async () => {
  const keys: string[] = [];
  const d = dispatcher(
    db,
    "demo",
    async (key) => {
      keys.push(key);
      if (keys.length === 1) throw Error("ack lost");
    },
    log,
  );
  expect(await d.dispatchNext()).toBe(false);
  const where = { eventKey: "ball:demo:1" };
  expect(await db.outboxEvent.findUnique({ where })).toMatchObject({
    status: "PENDING",
    retryCount: 1,
  });
  await db.outboxEvent.update({
    where,
    data: { status: "CLAIMED", leaseUntil: new Date(0), leaseToken: "old" },
  });
  expect(await d.dispatchNext()).toBe(true);
  expect(keys).toEqual([where.eventKey, where.eventKey]);
  expect((await db.outboxEvent.findUniqueOrThrow({ where })).status).toBe(
    "PUBLISHED",
  );
  await d.stop();
  expect(await d.dispatchNext()).toBe(false);
});
