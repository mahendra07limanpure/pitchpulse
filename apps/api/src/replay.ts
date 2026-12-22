import { WebSocket } from "ws";
import type { PrismaClient } from "@prisma/client";
import type { Config } from "./config.js";
import { eventFor } from "./simulation.js";
export const counters = () => ({
  active: 0,
  total: 0,
  closed: 0,
  resumes: 0,
  broadcasts: 0,
  replays: 0,
  duplicates: 0,
  gaps: 0,
  recoveries: 0,
  failures: 0,
  slow: 0,
  stale: 0,
});
export function subscription(
  ws: WebSocket,
  matchId: string,
  since: number,
  db: PrismaClient,
  env: Config,
  metrics: ReturnType<typeof counters>,
) {
  let cursor = since,
    busy = true,
    pong = true,
    bytes = 0;
  const pending = new Map<number, string>();
  const closeSlow = () => {
    metrics.slow++;
    ws.terminate();
  };
  function send(seq: number, wire: string) {
    if (ws.readyState !== WebSocket.OPEN) return false;
    if (ws.bufferedAmount + Buffer.byteLength(wire) > env.WS_BUFFER_BYTES) {
      closeSlow();
      return false;
    }
    ws.send(wire, (err) => {
      if (err) ws.terminate();
    });
    cursor = seq;
    return true;
  }
  async function catchUp(target: number, initial = false) {
    busy = true;
    try {
      if (initial)
        target = (
          await db.match.findUniqueOrThrow({
            where: { id: matchId },
            select: { lastSequence: true },
          })
        ).lastSequence;
      while (ws.readyState === WebSocket.OPEN) {
        while (cursor < target) {
          const batch = await db.ball.findMany({
            where: { matchId, seq: { gt: cursor, lte: target } },
            orderBy: { seq: "asc" },
            take: env.WS_REPLAY_BATCH,
          });
          if (!batch.length) throw Error("Incomplete history");
          for (const row of batch) {
            if (row.seq !== cursor + 1) throw Error("Noncontiguous history");
            if (!send(row.seq, JSON.stringify(eventFor(row)))) return;
            metrics.replays++;
          }
        }
        // No await between draining the tail and switching to the live writer.
        let gap = 0;
        for (const [seq, wire] of pending) {
          if (seq > cursor + 1) {
            gap = seq;
            break;
          }
          pending.delete(seq);
          bytes -= Buffer.byteLength(wire);
          if (seq <= cursor) metrics.duplicates++;
          else if (!send(seq, wire)) return;
        }
        if (!gap) break;
        target = gap;
      }
      busy = false;
      if (
        initial &&
        ws.protocol === "pitchpulse.v1" &&
        ws.readyState === WebSocket.OPEN
      )
        ws.send(JSON.stringify({ type: "ready", seq: cursor }));
    } catch {
      metrics.failures++;
      ws.terminate();
    }
  }
  function recover(seq: number) {
    if (!busy && seq > cursor) {
      metrics.gaps++;
      metrics.recoveries++;
      void catchUp(seq);
    }
  }
  ws.on("pong", () => {
    pong = true;
  });
  return {
    ws,
    needs: (seq: number) => !busy && seq > cursor,
    start: () => void catchUp(0, true),
    recover,
    heartbeat() {
      if (!pong) {
        metrics.stale++;
        ws.terminate();
        return;
      }
      pong = false;
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    },
    accept(seq: number, wire: string) {
      if (seq <= cursor || pending.has(seq)) {
        metrics.duplicates++;
        return;
      }
      if (!busy && seq === cursor + 1) {
        send(seq, wire);
        return;
      }
      bytes += Buffer.byteLength(wire);
      if (bytes > env.WS_BUFFER_BYTES) {
        closeSlow();
        return;
      }
      pending.set(seq, wire);
      recover(seq - 1);
    },
  };
}
