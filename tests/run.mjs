import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
const url = new URL(process.env.DATABASE_URL);
if (
  process.env.NODE_ENV === "production" ||
  ![url.hostname, new URL(process.env.REDIS_URL).hostname].every((host) =>
    ["127.0.0.1", "localhost"].includes(host),
  )
)
  throw Error("Use a local test database");
url.searchParams.set("schema", "test_" + randomBytes(8).toString("hex"));
Object.assign(process.env, {
  NODE_ENV: "test",
  GROQ_API_KEY: "",
  AI_DAILY_REQUESTS: "0",
  DATABASE_URL: url.href,
  JWT_SECRET: randomBytes(48).toString("hex"),
  ADMIN_EMAIL: "",
  ADMIN_PASSWORD: "",
});
function run(script, ...args) {
  const r = spawnSync(process.execPath, ["node_modules/" + script, ...args], {
    stdio: "inherit",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
run("prisma/build/index.js", "migrate", "deploy");
if (process.argv[2] === "target")
  run("vitest/vitest.mjs", "run", process.argv[3]);
else if (process.argv[2] === "scale")
  run("tsx/dist/cli.mjs", "tests/load/scale.mjs");
else if (process.argv[2] === "load") run("../tests/load/ws.mjs");
else if (["browser", "centre"].includes(process.argv[2]))
  run(
    "@playwright/test/cli.js",
    "test",
    "--config=tests/playwright.config.ts",
    ...(process.argv[2] === "centre" ? ["match.spec.ts"] : []),
  );
else {
  run("vitest/vitest.mjs", "run", "tests/contract");
  for (const suite of [
    "realtime",
    "features/predictions.test.ts",
    "features/ai.test.ts",
    "features/chat.test.ts",
    "features/summary.test.ts",
  ]) {
    url.searchParams.set("schema", "test_" + randomBytes(8).toString("hex"));
    process.env.DATABASE_URL = url.href;
    run("prisma/build/index.js", "migrate", "deploy");
    run("vitest/vitest.mjs", "run", "tests/" + suite);
  }
}
