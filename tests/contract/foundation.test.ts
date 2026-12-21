import { expect, test } from "vitest";
import request from "supertest";
import { createApp, createLogger } from "../../apps/api/src/app";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { healthPath, isHealthy } from "@pitchpulse/shared";

const origin = "http://localhost:3000";
const app = createApp([origin]);
test("literal health contract and browser policy", async () => {
  const res = await request(app)
    .get("/api/health")
    .set("Origin", origin)
    .expect(200)
    .expect("Content-Type", /json/)
    .expect("Access-Control-Allow-Origin", origin)
    .expect("X-Content-Type-Options", "nosniff");
  expect(res.text).toBe('{"status":"ok"}');
  expect(
    (await request(app).get(healthPath).set("Origin", "https://other.example"))
      .headers["access-control-allow-origin"],
  ).toBeUndefined();
});
test("web workspace predicate accepts only healthy responses", async () => {
  expect(healthPath).toBe("/api/health");
  expect(isHealthy((await request(app).get(healthPath)).body)).toBe(true);
  for (const invalid of [null, {}, "ok", { status: "failed" }])
    expect(isHealthy(invalid)).toBe(false);
});
test.each(["PORT", "NODE_ENV", "REDIS_URL", "DATABASE_URL", "CORS_ORIGINS"])(
  "rejects invalid %s without echoing values",
  (key) => {
    expect(() => config({ ...process.env, [key]: "private-value" })).toThrow(
      "Invalid environment fields: " + key,
    );
  },
);
test("redacts structured secrets and hides malformed input", async () => {
  let output = "";
  const logger = createLogger({
    write(s) {
      output += s;
    },
  });
  const value = "secret-value";
  logger.info(
    {
      password: value,
      req: { headers: { authorization: value, cookie: value } },
      DATABASE_URL: value,
      token: value,
      REDIS_URL: value,
    },
    "safe",
  );
  const res = await request(createApp([origin], logger))
    .post("/")
    .type("json")
    .send("{" + value)
    .expect(400);
  expect(output).toContain("safe");
  expect(output + res.text).not.toContain(value);
});
test("real PostgreSQL query and Redis ping", async () => {
  const client = storage(config(process.env));
  try {
    expect(await client.probe()).toEqual({ postgres: 1, redis: "PONG" });
  } finally {
    await client.close();
  }
}, 15000);
