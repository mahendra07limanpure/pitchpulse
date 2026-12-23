import { Router } from "express";
import { z } from "zod";
import type { Redis } from "ioredis";
import type { PrismaClient } from "@prisma/client";
import type { Config } from "./config.js";
import { authenticate, authorize } from "./auth.js";
import { windowLimit } from "./provider.js";
export const prefix = (e: Config) =>
  "pitchpulse:ai:" +
  (new URL(e.DATABASE_URL).searchParams.get("schema") ?? "public") +
  ":";
export const today = (e: Config) =>
  prefix(e) + new Date().toISOString().slice(0, 10);
export const mode = async (e: Config, r: Redis) =>
  (await r.get(prefix(e) + "mode")) || e.AI_COMMENTARY_MODE;
export async function eligibleSince(e: Config, r: Redis) {
  const m = await mode(e, r);
  if (
    m === "disabled" ||
    Number(await r.get(today(e) + ":rpm:" + Math.floor(Date.now() / 60000))) >=
      Math.max(1, Math.floor(e.AI_RPM * 0.7)) ||
    (await r.exists(prefix(e) + "pause")) ||
    Number(await r.get(today(e))) >= Math.floor(e.AI_DAILY_REQUESTS * 0.7)
  )
    return null;
  if (m === "always_on") return new Date(0);
  const key = prefix(e) + "sessions";
  if (!(await r.zcount(key, Date.now() + 1, "+inf"))) return null;
  const start = await r.get(key + ":start");
  return start ? new Date(Number(start)) : null;
}
const activate = `
local now=tonumber(ARGV[1])
local user=ARGV[2]
local used=tonumber(redis.call('GET',KEYS[2]) or 0)
local left=tonumber(ARGV[4])-used
local duration=math.min(left,tonumber(ARGV[3]),tonumber(ARGV[6])-now)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now)
local expiry=tonumber(redis.call('ZSCORE',KEYS[1],user) or 0)
if ARGV[5]=='stop' then
 redis.call('ZREM',KEYS[1],user)
 local refund=math.min(used,math.max(0,expiry-now))
 if refund>0 then redis.call('DECRBY',KEYS[2],refund) end
 left=left+refund
 expiry=0
elseif ARGV[5]=='start' and expiry==0 and duration>0 then
 if redis.call('ZCARD',KEYS[1])==0 then redis.call('SET',KEYS[1]..':start',now) end
 expiry=now+duration
 redis.call('ZADD',KEYS[1],expiry,user)
 redis.call('INCRBY',KEYS[2],duration)
 redis.call('EXPIRE',KEYS[2],172800)
 left=left-duration
end
return {expiry,left,redis.call('ZCARD',KEYS[1])}`;
export function controls(e: Config, db: PrismaClient, r: Redis) {
  const router = Router(),
    auth = authenticate(e, db);
  router.post("/:id/mode", auth, authorize("ADMIN"), async (req, res) => {
    const value = z
      .enum(["always_on", "disabled", "on_demand"])
      .safeParse(req.body?.mode);
    if (!value.success) return res.status(400).json({});
    await r.set(prefix(e) + "mode", value.data);
    return res.json({ mode: value.data });
  });
  router
    .route("/:id/access")
    .get(auth)
    .post(auth)
    .all(async (req, res) => {
      if (
        !["GET", "POST"].includes(req.method) ||
        !res.locals.user ||
        req.params.id !== "demo"
      )
        return res.status(404).json({});
      const { id, role } = res.locals.user,
        day = today(e),
        m = await mode(e, r);
      const action = req.method === "GET" ? "read" : req.body?.action;
      if (!["start", "stop", "read"].includes(action))
        return res.status(400).json({});
      const used = Number(await r.get(day)),
        available =
          !!e.GROQ_API_KEY &&
          used < Math.floor(e.AI_DAILY_REQUESTS * 0.7) &&
          !(await r.exists(prefix(e) + "pause"));
      const fail = (message: string) =>
        res.status(429).json({ error: { message } });
      if (action === "start") {
        if (!(await windowLimit(r, prefix(e) + "activate:" + id, 10, 60)))
          return fail("Too many activations. Please wait.");
        if (m !== "on_demand" || !available)
          return fail("Commentary disabled, cooling down or budget exhausted.");
      }
      const now = Date.now();
      const [until, remaining, count] = (await r.eval(
        activate,
        2,
        prefix(e) + "sessions",
        day + ":user:" + id,
        now,
        id,
        e.AI_COMMENTARY_SESSION_MINUTES * 60000,
        e.AI_COMMENTARY_USER_DAILY_MINUTES * 60000,
        action,
        (Math.floor(now / 86400000) + 1) * 86400000,
      )) as number[];
      if (action === "start" && !until)
        return fail("Daily allowance exhausted. Resets at midnight UTC.");
      return res.json({
        until,
        remaining,
        mode: m,
        available,
        admin:
          role === "ADMIN"
            ? {
                count,
                model: e.GROQ_MODEL,
                used,
                left: Math.max(0, e.AI_DAILY_REQUESTS - used),
                rpm: Number(
                  await r.get(day + ":rpm:" + Math.floor(Date.now() / 60000)),
                ),
                usage: await r.hgetall(day + ":usage"),
              }
            : undefined,
      });
    });
  return router;
}
