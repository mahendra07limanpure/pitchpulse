import { attachHub } from "./hub.js";
import { initialize, schedule } from "./simulation.js";
import { matchRouter } from "./matches.js";
import { authRouter } from "./auth.js";
import { createServer } from "node:http";
import { createApp, createLogger } from "./app.js";
import { config } from "./config.js";
import { storage } from "./storage.js";
const log = createLogger();
const env = config(process.env);
const services = storage(env);
const server = createServer(
  createApp(
    env.CORS_ORIGINS,
    log,
    await authRouter(env, services),
    matchRouter(env, services.db, services.redis),
  ),
);
let halt: (() => Promise<void>) | undefined;
let hub: ReturnType<typeof attachHub> | undefined;
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  const timeout = setTimeout(() => process.exit(1), 10000).unref();
  await hub?.stop();
  if (server.listening)
    await new Promise<void>((resolve) => server.close(() => resolve()));
  await halt?.();
  await services.close();
  clearTimeout(timeout);
  log.info("Shutdown complete");
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => void stop());
async function fail() {
  log.error("API startup failed. Check port and storage connectivity.");
  process.exitCode = 1;
  await stop();
}
server.on("error", () => void fail());
try {
  const result = await services.probe();
  if (result.postgres !== 1 || result.redis !== "PONG") throw Error();
  await initialize(services.db);
  if (!closing) hub = attachHub(server, services.db, env, log, services.redis);
  if (!closing)
    server.listen(env.PORT, () => {
      if (!closing && env.SIMULATOR_ENABLED === "true")
        halt = schedule(services.db, env, log);
      log.info({ port: env.PORT }, "API ready");
    });
} catch {
  await fail();
}
