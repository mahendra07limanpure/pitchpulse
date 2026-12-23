import { controls } from "./controls.js";
import { chat } from "./chat.js";
import { ask } from "./ask.js";
import { groq } from "./provider.js";
import type { Redis } from "ioredis";
import { predictions } from "./predictions.js";
import { Router } from "express";
import { once } from "node:events";
import { sequence, matchSchema } from "@pitchpulse/shared";
import { authenticate, authorize } from "./auth.js";
import type { Config } from "./config.js";
import type { PrismaClient } from "@prisma/client";
import { deliver, view } from "./simulation.js";
import { score } from "./cricket.js";
export function matchRouter(
  env: Config,
  db: PrismaClient,
  redis?: Redis,
  ai = redis ? groq(env, redis) : undefined,
) {
  const r = Router();
  r.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  if (redis)
    r.use(
      controls(env, db, redis),
      ask(env, db, redis, ai),
      chat(env, db, redis, ai),
    );
  r.get("/:id/summaries", async (req, res) => {
    const inningsId = req.query.inningsId;
    if (
      inningsId !== undefined &&
      (typeof inningsId !== "string" || !/^[-\w]{1,64}$/.test(inningsId))
    )
      return res.status(400).json({});
    const rows = await db.innings.findMany({
      where: {
        matchId: req.params.id,
        id: inningsId,
        summaryStatus: { in: ["AI", "STANDARD"] },
      },
      orderBy: { endSequence: "desc" },
      take: 10,
    });
    return res.json({
      summaries: rows.map((i) => ({
        type: "innings_summary",
        matchId: i.matchId,
        inningsId: i.id,
        innings: i.inningsNumber,
        matchCycle: i.matchCycle,
        source: i.summaryStatus,
        highlights: i.highlights,
      })),
    });
  });
  r.use(predictions(env, db));
  r.get("/", async (_req, res) => {
    const rows = await db.$transaction(
      (t) =>
        t.match.findMany({
          include: { innings: { where: { status: "LIVE" } }, players: true },
        }),
      { isolationLevel: "RepeatableRead" },
    );
    const matches = rows.map((m) => {
      const i = m.innings[0];
      const name = (id: string) => m.players.find((p) => p.id === id)!.name;
      return matchSchema.parse({
        ...m,
        simulated: true,
        isSimulated: true,
        matchCycle: i.matchCycle,
        innings: i.inningsNumber,
        inningsId: i.id,
        score: score(i.totalRuns, i.wickets, i.legalBalls),
        targetRuns: i.targetRuns,
        battingTeam: i.battingTeam,
        bowlingTeam: i.bowlingTeam,
        striker: name(i.strikerId),
        nonStriker: name(i.nonStrikerId),
        bowler: name(i.currentBowlerId),
        startSequence: i.startSequence,
        freeHit: i.freeHit,
      });
    });
    res.json({ matches });
  });
  r.get("/:id/balls", async (req, res) => {
    const since = sequence.safeParse(req.query.since);
    if (!since.success) {
      res.status(400).json({
        error: {
          code: "BAD_SEQUENCE",
          message: "Expected a nonnegative integer.",
        },
      });
      return;
    }
    const matchId = req.params.id;
    const m = await db.match.findUnique({ where: { id: matchId } });
    if (!m) {
      res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "Unknown match" } });
      return;
    }
    let cursor = since.data,
      separator = "";
    res.type("json").write('{"balls":[');
    const signal = new AbortController();
    res.on("close", () => signal.abort());
    while (cursor < m.lastSequence && !res.destroyed) {
      const rows = await db.ball.findMany({
        where: { matchId, seq: { gt: cursor, lte: m.lastSequence } },
        orderBy: { seq: "asc" },
        take: 256,
      });
      if (!rows.length) throw Error("Missing history");
      cursor = rows.at(-1)!.seq;
      if (
        !res.write(
          separator + rows.map((b) => JSON.stringify(view(b))).join(","),
        ) &&
        !res.destroyed
      )
        await once(res, "drain", { signal: signal.signal });
      separator = ",";
    }
    res.end("]}");
  });
  r.post(
    "/:id/simulate",
    authenticate(env, db),
    authorize("ADMIN"),
    async (req, res) => {
      const result = await deliver(db, env, String(req.params.id));
      if (result.status === 200) res.json({ ball: result.ball });
      else
        res.status(result.status).json({
          error:
            result.status === 409
              ? { code: "NOT_DUE", message: "Delivery not due" }
              : { code: "NOT_FOUND", message: "Unknown match" },
        });
    },
  );
  return r;
}
