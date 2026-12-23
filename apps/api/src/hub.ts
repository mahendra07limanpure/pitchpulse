import { bus } from "./bus.js";
import type { Redis } from "ioredis";
import { updateSchema } from "@pitchpulse/shared";
import { WebSocketServer } from "ws";
import type { Server } from "node:http";
import type { PrismaClient } from "@prisma/client";
import type { Logger } from "pino";
import { eventFor } from "./simulation.js";
import { sequence } from "@pitchpulse/shared";
import { dispatcher, type Publish } from "./outbox.js";
import { subscription, counters } from "./replay.js";
import type { Config } from "./config.js";

export function attachHub(
  server: Server,
  db: PrismaClient,
  env: Config,
  log: Logger,
  redis?: Redis,
) {
  const hub = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    maxPayload: env.WS_MAX_PAYLOAD,
    perMessageDeflate: false,
  });
  const room = new Set<ReturnType<typeof subscription>>();
  const metrics = counters();
  const matchId = env.SIMULATOR_MATCH_ID;
  let stopped = false;
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    function reject(status: number) {
      socket.end(
        "HTTP/1.1 " + status + " Rejected\r\nConnection: close\r\n\r\n",
      );
    }
    const url = URL.parse(req.url ?? "", "http://localhost");
    if (!url || url.pathname !== "/ws") return reject(404);
    if (req.headers.origin && !env.CORS_ORIGINS.includes(req.headers.origin))
      return reject(403);
    const q = url.searchParams,
      since = sequence.safeParse(q.get("since")),
      id = q.get("matchId");
    if (q.size !== 2 || !id || !since.success || !/^[-\w]{1,64}$/.test(id))
      return reject(400);
    if (id !== matchId) return reject(404);
    if (stopped || room.size >= env.WS_MAX_CONNECTIONS) return reject(503);
    hub.handleUpgrade(req, socket, head, (ws) => {
      const peer = subscription(ws, id, since.data, db, env, metrics);
      room.add(peer);
      metrics.active++;
      metrics.total++;
      if (since.data) metrics.resumes++;
      ws.on("error", () => ws.terminate());
      ws.on("message", () => ws.close(1008, "Read only"));
      ws.on("close", () => {
        room.delete(peer);
        metrics.active--;
        metrics.closed++;
      });
      peer.start();
    });
  });
  const publish: Publish = async (key, event, signal) => {
    signal.throwIfAborted();
    if (event.type !== "ball") throw Error("Expected ball");
    if (
      !room.size ||
      stopped ||
      event.matchId !== matchId ||
      key !== "ball:" + matchId + ":" + event.seq
    )
      throw Error("Invalid publication");
    const wire = JSON.stringify(event);
    for (const peer of room) peer.accept(event.seq, wire);
    metrics.broadcasts++;
  };
  const auxiliary: Publish = async (key, event, signal) => {
    signal.throwIfAborted();
    if (
      stopped ||
      event.type === "ball" ||
      event.matchId !== matchId ||
      !room.size
    )
      throw Error("Invalid update");
    const wire = JSON.stringify({ ...event, eventId: key });
    for (const peer of room)
      if (peer.ws.protocol === "pitchpulse.v1") {
        if (
          peer.ws.bufferedAmount + Buffer.byteLength(wire) >
          env.WS_BUFFER_BYTES
        )
          peer.ws.terminate();
        else if (peer.ws.readyState === 1) peer.ws.send(wire);
      }
  };
  const local: Publish = (key, event, signal) =>
    event.type === "ball"
      ? publish(key, event, signal)
      : auxiliary(key, event, signal);
  async function restore(since: Date) {
    let cursor: string | undefined;
    while (!stopped && room.size && transport) {
      const rows = await db.outboxEvent.findMany({
        where: { matchId, seq: null, publishedAt: { gte: since } },
        orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
        take: 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const row of rows)
        await transport.receive(
          row.eventKey,
          updateSchema.parse(row.payload),
          new AbortController().signal,
        );
      if (rows.length < 100) return;
      cursor = rows.at(-1)!.id;
    }
  }
  const transport = redis
    ? bus(redis, env.REDIS_CHANNEL + ":" + matchId, local, log, (since) => {
        void restore(since).catch(() =>
          log.warn("Auxiliary recovery interrupted"),
        );
      })
    : undefined;
  const lane = dispatcher(
    db,
    matchId,
    transport?.send ?? publish,
    log,
    () => metrics.failures++,
  );
  const updates = dispatcher(
    db,
    matchId,
    transport?.send ?? auxiliary,
    log,
    () => metrics.failures++,
    true,
  );

  const heartbeat = setInterval(() => {
    for (const peer of room) peer.heartbeat();
  }, env.WS_HEARTBEAT_MS);
  let lastCheck = 0,
    lastLog = Date.now(),
    timer: NodeJS.Timeout;
  async function tick() {
    let delay = 80;
    try {
      if (room.size && Date.now() - lastCheck >= 400) {
        lastCheck = Date.now();
        const { lastSequence } = await db.match.findUniqueOrThrow({
          where: { id: matchId },
          select: { lastSequence: true },
        });
        // A single missed tail is common to all fans. Read and encode it once.
        const behind = [...room].filter((peer) => peer.needs(lastSequence));
        if (behind.length) {
          const row = await db.ball.findUniqueOrThrow({
            where: { matchId_seq: { matchId, seq: lastSequence } },
          });
          const wire = JSON.stringify(eventFor(row));
          metrics.recoveries++;
          for (const peer of behind) peer.accept(lastSequence, wire);
        }
      }
      if (Date.now() - lastLog > 30000) {
        lastLog = Date.now();
        log.info(
          {
            ...metrics,
            backlog: await db.outboxEvent.count({
              where: { matchId, status: { not: "PUBLISHED" } },
            }),
          },
          "WebSocket delivery",
        );
      }
      if (room.size)
        void updates.dispatchNext().catch(() => metrics.failures++);
      if (room.size && (await lane.dispatchNext())) delay = 0;
    } catch {
      metrics.failures++;
      delay = 500;
      log.warn("Delivery loop retry");
    }
    if (!stopped)
      timer = setTimeout(() => {
        active = tick();
      }, delay);
  }
  let active = tick();
  return {
    metrics,
    publish,
    async stop() {
      stopped = true;
      transport?.stop();
      clearInterval(heartbeat);
      clearTimeout(timer);
      for (const peer of room) peer.ws.terminate();
      hub.close();
      await Promise.all([lane.stop(), updates.stop(), active]);
    },
  };
}
