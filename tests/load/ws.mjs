import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { config } from "../../apps/api/dist/config.js";
import { storage } from "../../apps/api/dist/storage.js";
import { createLogger } from "../../apps/api/dist/app.js";
import { initialize, schedule } from "../../apps/api/dist/simulation.js";
import { attachHub } from "../../apps/api/dist/hub.js";
import { processBatch } from "../../apps/api/dist/commentary.js";
import { matchRouter } from "../../apps/api/dist/matches.js";
import { authRouter } from "../../apps/api/dist/auth.js";
import { createApp } from "../../apps/api/dist/app.js";
import { randomUUID } from "node:crypto";
import request from "supertest";
const env = config(process.env);
if (!/test_[a-f0-9]{16}$/.test(env.DATABASE_URL) || env.NODE_ENV !== "test")
  throw Error("Use npm run load");
const services = storage(env);
await services.probe();
await initialize(services.db);
const server = createServer();
const log = createLogger({ write() {} });
async function mock(_, data) {
  await wait(1100);
  return Array.isArray(data)
    ? {
        commentaries: data.map(({ seq, choices }) => ({
          seq,
          text: choices[0],
        })),
      }
    : { verdict: "ALLOW" };
}
const api = request(
  createApp(
    [],
    log,
    await authRouter(env, services),
    matchRouter(env, services.db, services.redis, mock),
  ),
);
const signup = await api
  .post("/api/auth/signup")
  .send({ name: "Fan", email: "load@example.org", password: randomUUID() })
  .expect(201);
const post = (route, body) =>
  api
    .post("/api/matches/demo/" + route)
    .set("Authorization", "Bearer " + signup.body.token)
    .send(body)
    .expect(201);
await post("predictions", { innings: 1, over: 1, bucket: "6-10" });
const updates = { leaderboard: 0, chat: 0, commentary: 0 };
const hub = attachHub(server, services.db, env, log);
server.listen(0, "127.0.0.1");
await once(server, "listening");
const url =
  "ws://127.0.0.1:" + server.address().port + "/ws?matchId=demo&since=";
const clients = Array.from({ length: 55 }, () => ({
  seen: new Set(),
  cursor: 0,
  closed: false,
}));
const commits = new Map(),
  live = [],
  recovery = [];
let duplicate = 0,
  order = 0,
  unexpected = 0,
  replay = 0,
  unknown = 0;
async function connect(c) {
  const start = performance.now(),
    ws = new WebSocket(url + c.cursor, "pitchpulse.v1");
  c.ws = ws;
  ws.on("close", () => {
    if (!c.closed) unexpected++;
  });
  ws.on("error", () => unexpected++);
  ws.on("message", (raw) => {
    const time = performance.now();
    const { seq, type } = JSON.parse(raw.toString());
    if (type === "ready") return;
    if (Object.hasOwn(updates, type) && seq === undefined) {
      updates[type]++;
      return;
    }
    if (type !== "ball" || !commits.has(seq)) {
      unknown++;
      return;
    }
    if (c.seen.has(seq)) duplicate++;
    if (seq !== c.cursor + 1) order++;
    c.cursor = seq;
    c.seen.add(seq);
    if (seq <= c.until) {
      replay++;
      if (seq === c.until) recovery.push(time - start);
    } else live.push(time - commits.get(seq));
  });
  await once(ws, "open");
}
async function until(check) {
  const deadline = performance.now() + 35000;
  while (!check()) {
    if (performance.now() > deadline) throw Error("Test deadline");
    await wait(20);
  }
}
await Promise.all(clients.map(connect));
const start = performance.now(),
  cpu = process.cpuUsage();
const stop = schedule(services.db, env, log, (seq) =>
  commits.set(seq, performance.now()),
);
let running = true;
const work = (async () => {
  while (running) {
    await processBatch(services.db, env, mock);
    await wait(600);
  }
})();
const chat = (async () => {
  while (running) {
    await post("chat", { text: "Great shot!" });
    await wait(3500);
  }
})();
await until(() => clients.every((c) => c.cursor >= 5));
const subset = clients.slice(50);
await Promise.all(
  subset.map(async (c) => {
    c.closed = true;
    c.ws.close();
    await once(c.ws, "close");
  }),
);
await until(() => commits.size >= 9);
await Promise.all(
  subset.map((c) => {
    c.closed = false;
    c.until = commits.size;
    return connect(c);
  }),
);
await wait(Math.max(0, 123000 - (performance.now() - start)));
await stop();
running = false;
await Promise.all([work, chat]);
const duration = performance.now() - start;
const rows = await services.db.ball.findMany({ select: { seq: true } });
await wait(1200);
const missing = clients.reduce(
  (n, c) => n + rows.filter((b) => !c.seen.has(b.seq)).length,
  0,
);
const expected = rows.length * 55,
  expectedLive = expected - subset.reduce((n, c) => n + c.until - 5, 0);
live.sort((a, b) => a - b);
const p = (q) => live[Math.ceil(live.length * q) - 1];
const usage = process.cpuUsage(cpu);
const late = live.filter((ms) => ms > 1000).length;
console.log(
  JSON.stringify({
    updates,
    duration,
    clients: clients.length,
    committed: rows.length,
    expected,
    actual: live.length + replay,
    expectedLive,
    live: live.length,
    success: (100 * (expected - missing)) / expected,
    min: live[0],
    avg: live.reduce((a, b) => a + b, 0) / live.length,
    median: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
    late,
    missing,
    duplicate,
    order,
    unknown,
    unexpected,
    replay,
    recovery,
    cpu: usage,
    rss: process.memoryUsage().rss,
    hub: hub.metrics,
  }),
);
if (
  Object.values(updates).some((n) => !n) ||
  late ||
  missing ||
  duplicate ||
  order ||
  unknown ||
  unexpected ||
  recovery.length !== 5 ||
  live.length !== expectedLive ||
  rows.length < 41
)
  process.exitCode = 1;
for (const c of clients) c.closed = true;
await hub.stop();
server.close();
await services.close();
