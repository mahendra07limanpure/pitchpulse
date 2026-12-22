import type { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import {
  updateSchema,
  type Update,
  eventSchema,
  type CricketEvent,
} from "@pitchpulse/shared";
import type { Logger } from "pino";

export type Publish = (
  key: string,
  payload: CricketEvent | Update,
  signal: AbortSignal,
) => Promise<void>;
// One ordered lane per match. Acknowledge only once the transport accepts the event.
export function dispatcher(
  db: PrismaClient,
  matchId: string,
  publish: Publish,
  log: Logger,
  failed?: () => void,
  aux = false,
) {
  let active: Promise<boolean> | undefined;
  const shutdown = new AbortController();
  async function attempt() {
    const leaseToken = randomUUID();
    const row = await db.$transaction(async (t) => {
      const head = await t.outboxEvent.findFirst({
        where: {
          matchId,
          seq: aux ? null : { not: null },
          status: { not: "PUBLISHED" },
        },
        orderBy: aux ? [{ createdAt: "asc" }, { id: "asc" }] : { seq: "asc" },
      });
      if (!head) return;
      const [{ now }] = await t.$queryRaw<
        { now: Date }[]
      >`SELECT clock_timestamp() AS now`;
      const claim = await t.outboxEvent.updateMany({
        where: {
          id: head.id,
          OR: [
            { status: "PENDING", nextAttemptAt: { lte: now } },
            { status: "CLAIMED", leaseUntil: { lte: now } },
          ],
        },
        data: {
          leaseToken,
          status: "CLAIMED",
          leaseUntil: new Date(+now + 15000),
        },
      });
      if (claim.count) return head;
    });
    if (!row) return false;
    const where = { id: row.id, leaseToken, status: "CLAIMED" };
    try {
      const signal = AbortSignal.any([
        shutdown.signal,
        AbortSignal.timeout(10000),
      ]);
      signal.throwIfAborted();
      await publish(
        row.eventKey,
        (aux ? updateSchema : eventSchema).parse(row.payload),
        signal,
      );
      const ack = await db.outboxEvent.updateMany({
        where,
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      return ack.count === 1;
    } catch {
      failed?.();
      const delay = Math.min(60000, 250 * 2 ** Math.min(8, row.retryCount));
      await db.outboxEvent.updateMany({
        where,
        data: {
          status: "PENDING",
          retryCount: { increment: 1 },
          nextAttemptAt: new Date(Date.now() + delay),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      log.warn(
        { eventKey: row.eventKey, delay },
        "Publication retry scheduled",
      );
      return false;
    }
  }
  return {
    async dispatchNext() {
      if (active || shutdown.signal.aborted) return false;
      active = attempt();
      try {
        return await active;
      } finally {
        active = undefined;
      }
    },
    async stop() {
      shutdown.abort();
      await active;
    },
  };
}
