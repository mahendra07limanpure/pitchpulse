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
if (!ai) log.warn("Commentary disabled. Configure Groq and request budget.");
else
  try {
    await s.probe();
    while (!stopped) {
      try {
        const since = await eligibleSince(env, s.redis);
        if (!since || !(await processBatch(s.db, env, ai, since)))
          await pause(1000);
      } catch {
        log.warn("Commentary storage unavailable");
        await pause(3000);
      }
    }
  } finally {
    await s.close();
  }
