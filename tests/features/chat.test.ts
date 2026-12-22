import { test, expect } from "vitest";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { initialize, deliver } from "../../apps/api/src/simulation";
import { createApp, createLogger } from "../../apps/api/src/app";
import { matchRouter } from "../../apps/api/src/matches";
import { authRouter } from "../../apps/api/src/auth";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { attachHub } from "../../apps/api/src/hub";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
test("chat moderation, sliding limit, persistence and concurrent ball delivery", async () => {
  const env = config(process.env),
    s = storage(env),
    db = s.db;
  if (!env.DATABASE_URL.includes("test_")) throw Error();
  const server = createServer(),
    hub = attachHub(server, db, env, createLogger());
  try {
    await s.probe();
    await initialize(db);
    let calls = 0;
    const moderate = async (_: string, input: unknown) => {
      calls++;
      const { text } = input as { text: string };
      if (text === "down") throw Error();
      if (text === "invalid") return {};
      return { verdict: text === "hate" ? "BLOCK" : "ALLOW" };
    };
    const api = request(
      createApp(
        [],
        createLogger(),
        await authRouter(env, s),
        matchRouter(env, db, s.redis, moderate),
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

    const post = (text: string, who = token) =>
      api
        .post(path + "chat")
        .set("Authorization", "Bearer " + who)
        .send({ text });
    await api.post(path + "chat").expect(401);
    await post("  ").expect(400);
    await post("a".repeat(301)).expect(400);
    await post("kill yourself").expect(422);
    expect(calls).toBe(0);
    await post("hate").expect(422);
    await post("down").expect(503);
    await post("invalid").expect(503);
    expect(await db.chatMessage.count()).toBe(0);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const ws = new WebSocket(
      "ws://127.0.0.1:" + port + "/ws?matchId=demo&since=0",
      "pitchpulse.v1",
    );
    const seen: string[] = [],
      balls: number[] = [];
    ws.on("message", (raw) => {
      const e = JSON.parse(raw.toString());
      if (e.type === "chat") seen.push(e.message.id);
      if (e.type === "ball") balls.push(e.seq);
    });
    await once(ws, "message");
    await db.match.update({
      where: { id: "demo" },
      data: { nextDeliveryAt: new Date(0) },
    });
    const [responses] = await Promise.all([
      Promise.all(
        Array.from({ length: 9 }, (_, i) => post("Nice shot " + i, other)),
      ),
      deliver(db, env, "demo", () => 0.3),
    ]);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(4);
    const ids = responses
      .filter((r) => r.status === 201)
      .map((r) => r.body.message.id)
      .sort();
    expect(ids).toHaveLength(5);
    expect(calls).toBe(8);
    await post("again", other).expect(429);
    await expect
      .poll(() => seen.slice().sort(), { timeout: 4000 })
      .toEqual(ids);
    await expect.poll(() => balls).toEqual([1]);
    const history = (await api.get(path + "chat").expect(200)).body.messages;
    expect(history.map((m: { id: string }) => m.id).sort()).toEqual(ids);
    expect(Object.keys(history[0]).sort()).toEqual([
      "createdAt",
      "id",
      "name",
      "text",
    ]);
    expect((await api.get(path + "chat?limit=2")).body.messages).toEqual(
      history.slice(-2),
    );
    await api.get(path + "chat?limit=101").expect(400);
    ws.terminate();
  } finally {
    await hub.stop();
    server.close();
    await s.close();
  }
}, 20000);
