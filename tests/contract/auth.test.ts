import { beforeAll, afterAll, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { SignJWT } from "jose";
import argon from "argon2";
import { config } from "../../apps/api/src/config";
import { storage } from "../../apps/api/src/storage";
import { createApp, createLogger } from "../../apps/api/src/app";
import { authRouter, authenticate, authorize } from "../../apps/api/src/auth";
import { provision } from "../../apps/api/src/accounts";
const env = config(process.env);
if (
  env.NODE_ENV !== "test" ||
  !/^test_[0-9a-f]{16}$/.test(
    new URL(env.DATABASE_URL).searchParams.get("schema") ?? "",
  )
)
  throw Error("Use npm test");
const services = storage(env);
const { db } = services;
let log = "";
const logger = createLogger({
  write(s) {
    log += s;
  },
});
const fan = { name: "Fan", email: " Fan@Example.org ", password: randomUUID() };
const admin = {
  ADMIN_EMAIL: "admin@example.org",
  ADMIN_PASSWORD: randomUUID(),
};
const router = await authRouter(
  { ...env, SIGNUP_LIMIT: 100, LOGIN_LIMIT: 100 },
  services,
);
router.get(
  "/test-admin",
  authenticate(env, db),
  authorize("ADMIN"),
  (_req, res) => {
    res.sendStatus(204);
  },
);
const api = request(createApp([], logger, router));
const signup = (body: object) => api.post("/api/auth/signup").send(body);
const login = (body: object) => api.post("/api/auth/login").send(body);
const me = (token: string) =>
  api.get("/api/auth/me").set("Authorization", "Bearer " + token);
let token: string, id: string;
beforeAll(async () => {
  await services.probe();
  const r = await signup({ ...fan, role: "ADMIN" }).expect(201);
  token = r.body.token;
  id = r.body.user.id;
  expect(r.body).toEqual({
    token: expect.any(String),
    user: {
      id: expect.any(String),
      email: "fan@example.org",
      name: "Fan",
      role: "FAN",
    },
  });
});
afterAll(async () => {
  await services.close();
});
test("migration, normalized unique FAN and persistent Argon2id hash", async () => {
  const row = await db.user.findUniqueOrThrow({ where: { id } });
  expect(row.passwordHash.startsWith("$argon2id$")).toBe(true);
  expect(await argon.verify(row.passwordHash, fan.password)).toBe(true);
  expect(row.role).toBe("FAN");
  await signup({ ...fan, email: row.email }).expect(409);
  await expect(
    db.user.create({
      data: {
        name: "duplicate",
        email: row.email,
        passwordHash: row.passwordHash,
      },
    }),
  ).rejects.toMatchObject({ code: "P2002" });
});
test.each([
  { ...fan, email: "wrong" },
  { ...fan, password: "short" },
  { ...fan, password: "X".repeat(129) },
  { email: fan.email, password: fan.password },
])("invalid signup %#", async (body) => {
  await signup(body).expect(400);
});
test("concurrent registration has one winner", async () => {
  const results = await Promise.all(
    ["other", "OTHER", "Other"].map((name) =>
      signup({ ...fan, email: name + "@example.org" }),
    ),
  );
  expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
});
test("login and restoration only return public fields", async () => {
  const r = await login(fan).expect(200);
  expect(r.body.user).toEqual({
    id,
    name: "Fan",
    role: "FAN",
    email: "fan@example.org",
  });
  expect(Object.keys(r.body).sort()).toEqual(["token", "user"]);
  expect((await me(r.body.token).expect(200)).body).toEqual({
    user: r.body.user,
  });
});
test("wrong password and unknown account are indistinguishable", async () => {
  const a = await login({ ...fan, password: randomUUID() }).expect(401);
  const b = await login({ ...fan, email: "nobody@example.org" }).expect(401);
  expect(a.body).toEqual(b.body);
});
test("missing, invalid and tampered credentials", async () => {
  await api.get("/api/auth/me").expect(401);
  await me("invalid").expect(401);
  await me(token.slice(0, -6) + "ABCDEF").expect(401);
});
test.each(["expired", "HS512", "issuer", "audience"])(
  "rejects %s",
  async (kind) => {
    const bad = await new SignJWT({})
      .setProtectedHeader({ alg: kind === "HS512" ? kind : "HS256" })
      .setSubject(id)
      .setIssuedAt()
      .setExpirationTime(kind === "expired" ? 1 : "1h")
      .setIssuer(kind === "issuer" ? "other" : env.JWT_ISSUER)
      .setAudience(kind === "audience" ? "other" : env.JWT_AUDIENCE)
      .sign(Buffer.from(env.JWT_SECRET));
    await me(bad).expect(401);
  },
);
test("admin script is idempotent and refuses promotion, role checked per request", async () => {
  await expect(
    provision(db, { ...admin, ADMIN_EMAIL: fan.email }),
  ).rejects.toThrow("Cannot promote");
  await provision(db, admin);
  await provision(db, admin);
  expect(
    await db.user.count({ where: { role: "ADMIN", email: admin.ADMIN_EMAIL } }),
  ).toBe(1);
  const path = "/api/auth/test-admin";
  await api
    .get(path)
    .set("Authorization", "Bearer " + token)
    .set("X-Role", "ADMIN")
    .expect(403);
  const r = await login({
    email: admin.ADMIN_EMAIL,
    password: admin.ADMIN_PASSWORD,
  }).expect(200);
  await api
    .get(path)
    .set("Authorization", "Bearer " + r.body.token)
    .expect(204);
  await db.user.update({
    where: { email: admin.ADMIN_EMAIL },
    data: { role: "FAN" },
  });
  await api
    .get(path)
    .set("Authorization", "Bearer " + r.body.token)
    .expect(403);
});
test("production refuses insecure secret and logger removes sensitive data", () => {
  expect(() =>
    config({
      ...process.env,
      NODE_ENV: "production",
      JWT_SECRET: "a".repeat(64),
    }),
  ).toThrow();
  logger.info({
    passwordHash: fan.password,
    JWT_SECRET: env.JWT_SECRET,
    req: { headers: { authorization: token }, body: fan },
  });
  for (const value of [fan.password, env.JWT_SECRET, token])
    expect(log.includes(value)).toBe(false);
});
test("atomic rate limits and expiration for both routes", async () => {
  const limits = {
    ...env,
    DATABASE_URL: env.DATABASE_URL + "a",
    AUTH_WINDOW_SECONDS: 1,
    LOGIN_LIMIT: 2,
    SIGNUP_LIMIT: 2,
  };
  const isolated = storage(limits);
  try {
    await isolated.probe();
    const limited = request(
      createApp([], logger, await authRouter(limits, isolated)),
    );
    for (const route of ["signup", "login"]) {
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          limited
            .post("/api/auth/" + route)
            .set("X-Forwarded-For", randomUUID())
            .send({}),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([
        400, 400, 429, 429, 429,
      ]);
    }
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await limited.post("/api/auth/login").send({}).expect(400);
    isolated.redis.disconnect();
    await limited.post("/api/auth/login").send({}).expect(503);
  } finally {
    await isolated.close();
  }
});
