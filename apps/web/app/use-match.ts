"use client";
import { updateSchema } from "@pitchpulse/shared";
import { useEffect, useState } from "react";
import {
  matchesSchema,
  historySchema,
  eventSchema,
  type MatchView,
  type Delivery,
} from "@pitchpulse/shared";
type State =
  "Connecting" | "Live" | "Reconnecting" | "Offline" | "Synchronizing";
const api = process.env.NEXT_PUBLIC_API_URL!;
async function get(path: string, signal: AbortSignal) {
  const res = await fetch(api + "/api/matches" + path, {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  if (!res.ok) throw Error();
  return res.json();
}
export function useMatch(depth: number) {
  const [data, setData] = useState<{ match?: MatchView; balls: Delivery[] }>();
  const [status, setStatus] = useState<State>("Connecting");
  useEffect(() => {
    let socket: WebSocket | undefined,
      attempt = 0,
      version = 0,
      cursor: number | undefined;
    let retry: ReturnType<typeof setTimeout>,
      watch: ReturnType<typeof setTimeout>;
    const abort = new AbortController();
    function cancel() {
      version++;
      clearTimeout(retry);
      clearTimeout(watch);
      socket?.close();
      socket = undefined;
    }
    function reconnect() {
      cancel();
      if (!navigator.onLine) {
        setStatus("Offline");
        return;
      }
      setStatus("Reconnecting");
      const delay = Math.min(15000, 400 * 2 ** Math.min(attempt++, 6));
      retry = setTimeout(connect, delay * (0.6 + Math.random() * 0.4));
    }
    async function connect() {
      cancel();
      const generation = version;
      if (!navigator.onLine) {
        setStatus("Offline");
        return;
      }
      try {
        if (cursor === undefined) {
          const match = matchesSchema
            .parse(await get("", abort.signal))
            .matches.find((m) => m.id === "demo");
          if (!match) throw Error();
          const history = await get(
            "/demo/balls?since=" + Math.max(0, match.lastSequence - depth),
            abort.signal,
          );
          if (version !== generation) return;
          const balls = historySchema
            .parse(history)
            .balls.filter((b) => b.seq <= match.lastSequence)
            .reverse();
          cursor = match.lastSequence;
          setData({ match, balls });
        }
        const url = new URL("/ws", api);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("matchId", "demo");
        url.searchParams.set("since", String(cursor));
        const ws = new WebSocket(url, "pitchpulse.v1");
        socket = ws;
        function arm() {
          clearTimeout(watch);
          watch = setTimeout(reconnect, 20000);
        }
        arm();
        ws.onopen = () => {
          if (socket === ws) setStatus("Synchronizing");
        };
        ws.onclose = () => {
          if (socket === ws) reconnect();
        };
        ws.onmessage = ({ data: raw }) => {
          if (socket !== ws) return;
          arm();
          try {
            const message = JSON.parse(raw);
            if (message.type === "ready") {
              if (message.seq !== cursor) throw Error();
              attempt = 0;
              setStatus("Live");
              return;
            }
            if (message.type !== "ball") {
              const update = updateSchema.safeParse(message);
              if (update.success && update.data.matchId === "demo")
                window.dispatchEvent(
                  new CustomEvent("pitch-update", { detail: update.data }),
                );
              return;
            }
            const delivery = eventSchema.parse(message);
            if (delivery.matchId !== "demo" || cursor === undefined)
              throw Error();
            if (delivery.seq <= cursor) return;
            if (delivery.seq !== cursor + 1) throw Error();
            const match = delivery.match;
            if (!match || match.lastSequence !== delivery.seq) {
              cursor = undefined;
              throw Error();
            }
            cursor = delivery.seq;
            setData((old) => ({
              match,
              balls: [delivery, ...(old?.balls ?? [])].slice(0, depth),
            }));
          } catch {
            reconnect();
          }
        };
      } catch {
        if (version === generation) reconnect();
      }
    }
    function offline() {
      cancel();
      setStatus("Offline");
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", connect);
    queueMicrotask(() => {
      if (!abort.signal.aborted) void connect();
    });
    return () => {
      cancel();
      abort.abort();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", connect);
    };
  }, [depth]);
  return { status, data };
}
