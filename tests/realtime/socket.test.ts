import { test, expect, afterAll } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { createLogger } from "../../apps/api/src/app";
import { attachHub } from "../../apps/api/src/hub";
import { deliver, initialize, eventFor } from "../../apps/api/src/simulation";
import { subscription, counters } from "../../apps/api/src/replay";
import { eventSchema, type CricketEvent } from "@pitchpulse/shared";
const env = {
  ...config(process.env),
  WS_REPLAY_BATCH: 1,
  WS_HEARTBEAT_MS: 1000,
  WS_MAX_CONNECTIONS: 4,
  SIMULATOR_WEIGHTS: [0, 0, 0, 0, 0, 0, 1, 0, 0],
};
if (!/test_[a-f0-9]{16}$/.test(env.DATABASE_URL) || env.NODE_ENV !== "test")
  throw Error("Run npm test");
const services = storage(env),
  db = services.db;
const log = createLogger({ write() {} });
async function start() {
  await initialize(db);
  const server = createServer();
  const hub = attachHub(server, db, env, log);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  return {
    hub,
    url: "ws://127.0.0.1:" + addr.port + "/ws?",
    async stop() {
      await hub.stop();
      server.close();
      await once(server, "close");
    },
  };
}
let app = await start();
afterAll(async () => {
  await app.stop();
  await services.close();
});
async function connect(since: number, autoPong = true) {
  const ws = new WebSocket(app.url + "matchId=demo&since=" + since, {
    autoPong,
  });
  const events: CricketEvent[] = [];
  ws.on("message", (raw) =>
    events.push(eventSchema.parse(JSON.parse(raw.toString()))),
  );
  await once(ws, "open");
  return { ws, events };
}
async function next() {
  await db.match.update({
    where: { id: "demo" },
    data: { nextDeliveryAt: new Date(0) },
  });
  await deliver(db, env, "demo");
}
test("validation, fan-out, disconnect, restart, replay through cycles and live handoff", async () => {
  for (const q of [
    "matchId=demo&since=-1",
    "matchId=&since=0",
    "matchId=missing&since=2",
    "matchId=demo&since=1.2",
    "matchId=demo",
  ]) {
    const ws = new WebSocket(app.url + q);
    expect(
      await new Promise<number>((resolve) =>
        ws.on("error", () => resolve(ws.readyState)),
      ),
    ).not.toBe(WebSocket.OPEN);
  }
  const a = await connect(0),
    b = await connect(0);
  await next();
  await expect.poll(() => b.events.length).toBe(1);
  expect(a.events).toEqual(b.events);
  expect(a.events[0]).toMatchObject({
    seq: 1,
    type: "ball",
    score: { wickets: 1 },
  });
  const closed = once(a.ws, "close");
  await app.stop();
  await closed;
  for (let i = 0; i < 20; i++) await next();
  app = await start();
  const c = await connect(1),
    d = await connect(0);
  await next();
  await expect.poll(() => c.events.length).toBe(21);
  await expect.poll(() => d.events.length).toBe(22);
  expect(c.events).toEqual(d.events.slice(1));
  expect(d.events.map((x) => x.seq)).toEqual(
    Array.from({ length: 22 }, (_, i) => i + 1),
  );
  expect(d.events[19].match?.matchCycle).toBe(2);
  expect(d.events[0].score.wickets).toBe(1);
  await expect
    .poll(() => db.outboxEvent.count({ where: { status: "PUBLISHED" } }))
    .toBe(22);
  const dup = eventFor(await db.ball.findFirstOrThrow({ where: { seq: 22 } }));
  await app.hub.publish("ball:demo:22", dup, new AbortController().signal);
  const e = await connect(22);
  await next();
  await expect.poll(() => e.events.length).toBe(1);
  expect(d.events.length).toBe(23);
  expect(e.events[0].seq).toBe(23);
  const dead = await connect(23, false);
  await once(dead.ws, "close");
  expect(app.hub.metrics.stale).toBeGreaterThan(0);
  for (const p of [c, d, e]) p.ws.close();
  await expect.poll(() => app.hub.metrics.active).toBe(0);
}, 30000);
test("gap, out-of-order arrival, lost tail and bounded slow consumer", async () => {
  const seen: number[] = [];
  const stats = counters();
  const socket = {
    on() {},
    readyState: 1,
    bufferedAmount: 0,
    send(s: string) {
      seen.push(JSON.parse(s).seq);
    },
    terminate() {
      Object.assign(socket, { readyState: 3 });
    },
  } as unknown as WebSocket;
  const peer = subscription(socket, "demo", 20, db, env, stats);
  peer.start();
  peer.accept(23, JSON.stringify({ seq: 23 }));
  peer.accept(22, JSON.stringify({ seq: 22 }));
  await expect.poll(() => seen.length).toBe(3);
  expect(seen).toEqual([21, 22, 23]);
  await next();
  await next();
  peer.accept(25, JSON.stringify({ seq: 25 }));
  await expect.poll(() => seen.length).toBe(5);
  expect(seen.slice(-2)).toEqual([24, 25]);
  await next();
  peer.recover(26);
  await expect.poll(() => seen.at(-1)).toBe(26);
  peer.accept(27, "x".repeat(env.WS_BUFFER_BYTES + 1));
  expect(stats.slow).toBe(1);
});
