import { summarize } from "./summary.js";
import { eligibleSince } from "./controls.js";
import { config } from "./config.js";
import { storage } from "./storage.js";
import { createLogger } from "./app.js";
import { groq } from "./provider.js";
import { processBatch } from "./commentary.js";
import { setTimeout as pause } from "node:timers/promises";
const env = config(process.env),
  log = createLogger(),
  s = storage(env);
const ai = groq(env, s.redis);
let stopped = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    stopped = true;
  });
if (!ai) log.warn("Provider disabled. Standard summaries only.");
try {
  await s.probe();
  while (!stopped) {
    try {
      await summarize(s.db, env.AI_ATTEMPTS, ai);
      const since = ai ? await eligibleSince(env, s.redis) : null;
      if (!ai || !since || !(await processBatch(s.db, env, ai, since)))
        await pause(1000);
    } catch {
      log.warn("Commentary storage unavailable");
      await pause(3000);
    }
  }
} finally {
  await s.close();
}
