import { authenticate } from "./auth.js";
import { today } from "./controls.js";
import type { Config } from "./config.js";
import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import type { Redis } from "ioredis";
import { windowLimit, type Provider } from "./provider.js";
import { score } from "./cricket.js";
export const refusal =
  "I don't have enough verified match data to answer that.";
export async function answer(
  db: PrismaClient,
  matchId: string,
  question: string,
) {
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[?!.]+$/, "")
    .replace(
      /^(what is |what's |who is |show me |tell me |how many |who has |who hit )?(the )?/,
      "",
    );
  return db.$transaction(
    async (t) => {
      const m = await t.match.findUnique({ where: { id: matchId } });
      if (!m) return null;
      const i = await t.innings.findFirstOrThrow({
        where: { matchId, status: "LIVE" },
      });
      const { totalRuns: r, wickets: w, legalBalls: l, targetRuns: target } = i;
      const s = score(r, w, l);
      if (
        /^(current )?(score|wickets|overs|overs bowled|wickets have fallen|run rate)$/.test(
          q,
        )
      )
        return (
          i.battingTeam +
          " " +
          r +
          "/" +
          w +
          " in " +
          s.overs +
          " overs. Run rate " +
          s.runRate +
          "."
        );
      if (/^(target|required run rate)$/.test(q))
        return target
          ? "Target " +
              target +
              ". Required rate " +
              (((target - r) * 6) / (120 - l)).toFixed(2) +
              "."
          : refusal;
      if (/^(last )?(match result|result)$/.test(q))
        return m.result ? "Previous match: " + m.result : refusal;
      if (/^previous innings( summary)?$/.test(q)) {
        const prev = await t.innings.findFirst({
          where: { matchId, status: "COMPLETE" },
          orderBy: { endSequence: "desc" },
        });
        return prev
          ? prev.battingTeam +
              " " +
              prev.totalRuns +
              "/" +
              prev.wickets +
              " in " +
              score(prev.totalRuns, prev.wickets, prev.legalBalls).overs +
              " overs."
          : refusal;
      }
      const balls = await t.ball.findMany({
        where: { inningsId: i.id },
        orderBy: { seq: "asc" },
      });
      if (!balls.length) return refusal;
      if (/^(recent deliveries|last six balls|last ball)$/.test(q))
        return (
          "Recent: " +
          balls
            .slice(q === "last ball" ? -1 : -6)
            .map((b) =>
              b.isWicket ? "W" : (b.extraType ?? String(b.totalRuns)),
            )
            .join(", ") +
          "."
        );
      if (
        /^(what happened in the |last completed |last )?(last over|over)$/.test(
          q,
        )
      ) {
        const over = Math.floor(l / 6),
          rows = balls.filter((b) => b.over === over);
        return rows.length
          ? "Over " +
              over +
              ": " +
              rows.reduce((a, b) => a + b.totalRuns, 0) +
              " runs, " +
              rows.filter((b) => b.isWicket).length +
              " wickets."
          : refusal;
      }
      if (/^(current )?partnership$/.test(q))
        return (
          "Partnership: " +
          balls
            .slice(balls.findLastIndex((b) => b.isWicket) + 1)
            .reduce((a, b) => a + b.totalRuns, 0) +
          " runs."
        );
      const players = await t.player.findMany({
        where: { matchId },
        orderBy: { battingOrder: "asc" },
      });
      const stats = players.map((p) => {
        const bat = balls.filter((b) => b.strikerId === p.id),
          bowled = balls.filter((b) => b.bowlerId === p.id);
        return {
          ...p,
          bat,
          bowled,
          runs: bat.reduce((a, b) => a + b.batsmanRuns, 0),
          sixes: bat.filter((b) => b.batsmanRuns === 6).length,
          boundaries: bat.filter((b) => b.batsmanRuns >= 4).length,
        };
      });
      const batters = stats.filter((p) => p.bat.length);
      if (/^(sixes|boundaries)( have been hit)?$/.test(q)) {
        const field = q.startsWith("six") ? "sixes" : "boundaries";
        return (
          "This innings: " +
          batters.reduce((a, p) => a + p[field], 0) +
          " " +
          field +
          "."
        );
      }
      if (/^(current )?(top scorer|most boundaries|most sixes)$/.test(q)) {
        const k = q.endsWith("sixes")
          ? "sixes"
          : q.endsWith("boundaries")
            ? "boundaries"
            : "runs";
        const best = Math.max(...batters.map((p) => p[k]));
        return (
          batters
            .filter((p) => p[k] === best)
            .map((p) => p.name)
            .join(", ") +
          ": " +
          best +
          " " +
          k +
          " this innings."
        );
      }
      const player = stats.find((p) =>
        [p.id, p.name].some(
          (n) =>
            q === n.toLowerCase() + " stats" ||
            q === n.toLowerCase() + " statistics" ||
            q === n.toLowerCase(),
        ),
      );
      if (player && !player.bat.length && !player.bowled.length) return refusal;
      if (
        player?.bowled.length ||
        /^(current )?bowler( stats| statistics)?$/.test(q)
      ) {
        const p = player ?? stats.find((p) => p.id === i.currentBowlerId)!;
        return (
          p.name +
          ": " +
          p.bowled.filter((b) => b.isWicket).length +
          " wickets for " +
          p.bowled.reduce((a, b) => a + b.totalRuns, 0) +
          " runs."
        );
      }
      if (player || /^(batter|batsman|batsmen)( stats| statistics)$/.test(q))
        return (player ? [player] : batters)
          .map((p) => p.name + ": " + p.runs + " runs")
          .join(", ");
      return refusal;
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export function ask(
  env: Config,
  db: PrismaClient,
  redis: Redis,
  ai?: Provider,
) {
  const router = Router();
  router.post("/:id/ask", authenticate(env, db), async (req, res) => {
    const input = z
      .string()
      .trim()
      .min(1)
      .max(240)
      .safeParse(req.body?.question);
    if (!input.success) {
      res.status(400).json({ error: { message: "Enter a short question." } });
      return;
    }
    try {
      if (
        !(await windowLimit(
          redis,
          today(env) + ":ask:" + res.locals.user.id,
          env.AI_ASK_USER_DAILY_LIMIT,
          172800,
        ))
      ) {
        res.status(429).json({
          error: {
            message: "Daily question limit reached. Resets at midnight UTC.",
          },
        });
        return;
      }
    } catch {
      res.status(503).json({ error: { message: "Please try again." } });
      return;
    }
    const fact = await answer(db, String(req.params.id), input.data);
    if (!fact) {
      res.status(404).json({ error: { message: "Unknown match" } });
      return;
    }
    let result = fact,
      source = "Stored data";
    if (
      ai &&
      fact !== refusal &&
      !/^(current )?(run rate|score|overs|wickets)\??$/i.test(input.data)
    ) {
      const choices = [fact, "From the scorecard: " + fact];
      try {
        const cache = today(env) + ":verified:" + req.params.id + ":" + fact;
        const cached = await redis.get(cache);
        const response = z
          .object({ answer: z.string() })
          .strict()
          .parse(
            cached
              ? { answer: cached }
              : await ai(
                  'Choose a supplied verified answer verbatim. Return {"answer":"..."}.',
                  { question: input.data, choices },
                  "ask",
                ),
          );
        if (choices.includes(response.answer)) {
          result = response.answer;
          source = "AI + stored data";
          if (!cached) await redis.set(cache, result, "EX", 60);
        }
      } catch {
        /* Verified fallback remains available. */
      }
    }
    res.set("X-Answer-Source", source).json({ answer: result });
  });
  router.get("/:id/commentary", async (req, res) => {
    res.json({
      lines: await db.ball.findMany({
        where: { matchId: req.params.id, commentaryStatus: "GENERATED" },
        orderBy: { seq: "desc" },
        take: 100,
        select: { seq: true, commentary: true },
      }),
    });
  });
  return router;
}
