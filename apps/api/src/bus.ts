import type { Redis } from "ioredis";
import type { Logger } from "pino";
import { eventSchema, updateSchema } from "@pitchpulse/shared";
import type { Publish } from "./outbox.js";

export function bus(
  redis: Redis,
  channel: string,
  deliver: Publish,
  log: Logger,
  recover: (since: Date) => void,
) {
  const subscriber = redis.duplicate({
    lazyConnect: true,
    autoResubscribe: false,
  });
  let closed = false,
    offline: Date | undefined;
  subscriber.on("close", () => {
    offline ??= new Date(Date.now() - 2000);
  });
  const seen = new Set<string>();
  subscriber.on("error", () => log.warn("Event subscriber unavailable"));
  subscriber.on("ready", () => {
    void subscriber
      .subscribe(channel)
      .then(() => {
        log.info({ channel }, "Event subscription ready");
        if (offline) recover(offline);
        offline = undefined;
      })
      .catch(() => {
        if (!closed) subscriber.disconnect(true);
      });
  });
  const receive: Publish = async (key, event, signal) => {
    if (event.type !== "ball") {
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > 4096) seen.delete(seen.values().next().value!);
    }
    await deliver(key, event, signal);
  };
  subscriber.on("message", (name, raw) => {
    if (name !== channel || closed) return;
    try {
      const { key, event } = JSON.parse(raw);
      if (typeof key !== "string") throw Error();
      const data = (event?.type === "ball" ? eventSchema : updateSchema).parse(
        event,
      );
      void receive(key, data, new AbortController().signal).catch(() =>
        log.warn("Skipped publication"),
      );
    } catch {
      log.warn("Invalid event envelope");
    }
  });
  void subscriber
    .connect()
    .catch(() => log.warn("Waiting for subscriber reconnect"));
  const send: Publish = async (key, event, signal) => {
    signal.throwIfAborted();
    if (!(await redis.publish(channel, JSON.stringify({ key, event }))))
      throw Error("No subscriber");
  };
  return {
    send,
    receive,
    stop() {
      closed = true;
      subscriber.disconnect();
    },
  };
}
