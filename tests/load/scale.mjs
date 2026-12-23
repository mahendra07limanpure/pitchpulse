import { fork } from "node:child_process";
import { createServer } from "node:http";
import net from "node:net";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { config } from "../../apps/api/src/config.ts";
import { storage } from "../../apps/api/src/storage.ts";
import { initialize, schedule } from "../../apps/api/src/simulation.ts";
import { processBatch } from "../../apps/api/src/commentary.ts";
import { attachHub } from "../../apps/api/src/hub.ts";
import { authRouter } from "../../apps/api/src/auth.ts";
import { matchRouter } from "../../apps/api/src/matches.ts";
import { createApp, createLogger } from "../../apps/api/src/app.ts";

if (
  !/test_[a-f0-9]{16}$/.test(process.env.DATABASE_URL) ||
  process.env.NODE_ENV !== "test"
)
  throw Error("Use npm run scale");
const env = config({
  ...process.env,
  SIMULATOR_INTERVAL_MS: "1100",
  AI_BATCH_WAIT_MS: "0",
});
const s = storage(env);
await s.probe();
await initialize(s.db);
if (process.send) {
  const log = createLogger({ write() {} });
  const app = createApp(
    [],
    log,
    await authRouter(env, s),
    matchRouter(env, s.db, s.redis, async () => ({ verdict: "ALLOW" })),
  );
  const server = createServer(app),
    hub = attachHub(server, s.db, env, log, s.redis);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  process.send({ port: server.address().port });
  let halt;
  process.on("message", async (cmd) => {
    if (cmd === "start")
      halt = schedule(s.db, env, log, (seq) =>
        process.send({ seq, at: Date.now() }),
      );
    if (cmd === "stop") {
      await halt?.();
      await hub.stop();
      server.close();
      await s.close();
      process.exit(0);
    }
  });
  process.on("disconnect", () => process.exit());
} else {
  const children = new Set(),
    commits = new Map(),
    sockets = new Set(),
    links = new Set();
  let down = false;
  const endpoint = new URL(env.REDIS_URL);
  const upstream = new URL(env.REDIS_URL);
  const proxy = net.createServer((c) => {
    if (down) return c.destroy();
    const dest = net.connect(+upstream.port || 6379, upstream.hostname);
    for (const x of [c, dest]) {
      links.add(x);
      x.on("error", () => x.destroy());
      x.on("close", () => {
        links.delete(x);
        c.destroy();
        dest.destroy();
      });
    }
    c.pipe(dest).pipe(c);
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  endpoint.port = String(proxy.address().port);
  endpoint.hostname = "127.0.0.1";
  const channel = randomUUID();
  async function launch() {
    const child = fork(new URL(import.meta.url), [], {
      execArgv: ["--import", "tsx"],
      env: { ...process.env, REDIS_CHANNEL: channel, REDIS_URL: endpoint.href },
    });
    children.add(child);
    child.on("message", (m) => {
      if (m.seq) {
        assert(!commits.has(m.seq));
        commits.set(m.seq, m.at);
      }
    });
    child.once("exit", () => children.delete(child));
    const [{ port }] = await once(child, "message", {
      signal: AbortSignal.timeout(15000),
    });
    return { child, port };
  }
  const clients = Array.from({ length: 50 }, () => ({
    seq: 0,
    events: new Set(),
    chats: new Set(),
  }));
  let duplicate = 0,
    order = 0,
    replay = 0;
  const samples = [];
  async function connect(c, instance) {
    const ws = new WebSocket(
      "ws://127.0.0.1:" + instance.port + "/ws?matchId=demo&since=" + c.seq,
      "pitchpulse.v1",
    );
    sockets.add(ws);
    c.ws = ws;
    let ready = false;
    const gate = Promise.withResolvers();
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === "ready") {
        ready = true;
        gate.resolve();
        return;
      }
      if (m.type !== "ball") {
        c.events.add(m.type);
        if (m.type === "chat") c.chats.add(m.message.id);
        return;
      }
      if (m.seq <= c.seq) duplicate++;
      if (m.seq !== c.seq + 1) order++;
      c.seq = m.seq;
      if (ready) samples.push([m.seq, Date.now()]);
      else replay++;
    });
    await gate.promise;
  }
  async function until(fn) {
    for (let i = 0; i < 500; i++) {
      if (fn()) return;
      await wait(50);
    }
    throw Error("Deadline");
  }
  const watchdog = setTimeout(() => {
    console.error("Timed out");
    process.exit(1);
  }, 65000);
  try {
    const [a, b] = await Promise.all([launch(), launch()]);
    console.log("Ports", a.port, b.port);
    await Promise.all(clients.map((c, i) => connect(c, i < 25 ? a : b)));
    async function post(path, body, token) {
      const r = await fetch("http://127.0.0.1:" + a.port + "/api/" + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, 201);
      return r.json();
    }
    const { token } = await post("auth/signup", {
      email: "scale@example.org",
      name: "Fan",
      password: randomUUID(),
    });
    await post(
      "matches/demo/predictions",
      { innings: 1, over: 1, bucket: "6-10" },
      token,
    );
    a.child.send("start");
    b.child.send("start");
    await until(() => clients.every((c) => c.seq >= 3));
    await post("matches/demo/chat", { text: "Great shot!" }, token);
    await processBatch(s.db, env, async (_, data) => ({
      commentaries: data.map((x) => ({ seq: x.seq, text: x.choices[0] })),
    }));
    await until(() =>
      clients.every((c) =>
        ["leaderboard", "chat", "commentary"].every((k) => c.events.has(k)),
      ),
    );
    down = true;
    for (const l of links) l.destroy();
    const at = commits.size;
    await until(() => clients.every((c) => c.seq >= at + 2));
    down = false;
    await wait(2300);
    await post("matches/demo/chat", { text: "Nice recovery" }, token);
    await until(() => clients.every((c) => c.chats.size === 2));
    await wait(600);
    const closed = once(b.child, "exit");
    b.child.send("stop");
    await closed;
    await wait(1300);
    const restarted = await launch();
    await Promise.all(
      clients.slice(25).map((c, i) => connect(c, i === 0 ? a : restarted)),
    );
    restarted.child.send("start");
    const goal = commits.size + 3;
    await until(() => clients.every((c) => c.seq >= goal));
    const rows = await s.db.ball.findMany({ orderBy: { seq: "asc" } });
    const lat = samples
      .map(([seq, time]) => time - commits.get(seq))
      .sort((a, b) => a - b);
    const expected = rows.length * 50,
      received = samples.length + replay;
    const stats = {
      clients: 50,
      expected,
      received,
      success: (100 * received) / expected,
      avg: lat.reduce((a, b) => a + b) / lat.length,
      p95: lat[Math.ceil(lat.length * 0.95) - 1],
      p99: lat[Math.ceil(lat.length * 0.99) - 1],
      max: lat.at(-1),
      late: lat.filter((n) => n > 1000).length,
      missing: expected - received,
      duplicate,
      order,
      replay,
      minGap: Math.min(
        ...rows.slice(1).map((x, i) => x.createdAt - rows[i].createdAt),
      ),
    };
    console.log(stats);
    assert(
      // The scheduler permits at most 50 ms of drift correction.
      stats.minGap >= env.SIMULATOR_INTERVAL_MS - 50 &&
        stats.max <= 1000 &&
        stats.missing === 0 &&
        !duplicate &&
        !order &&
        replay > 0 &&
        lat.every(Number.isFinite),
    );
  } finally {
    clearTimeout(watchdog);
    for (const ws of sockets) ws.terminate();
    for (const c of children) c.send("stop");
    proxy.close();
    await s.close();
  }
}
