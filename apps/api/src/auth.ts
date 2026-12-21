import { Router, type Response, type RequestHandler } from "express";
import { SignJWT, jwtVerify } from "jose";
import { randomUUID } from "node:crypto";
import argon from "argon2";
import type { Role } from "@prisma/client";
import type { Config } from "./config.js";
import type { storage } from "./storage.js";
import {
  credentials,
  signup,
  publicFields,
  hash,
  duplicate,
} from "./accounts.js";

type Services = ReturnType<typeof storage>;
const reject = (
  res: Response,
  status: number,
  code: string,
  message: string,
) => {
  res.status(status).json({ error: { code, message } });
};
const unauthorized = (res: Response) =>
  reject(res, 401, "UNAUTHORIZED", "Authentication required.");
const key = (env: Config) => Buffer.from(env.JWT_SECRET, "utf8");
export function authenticate(env: Config, db: Services["db"]): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(
      req.get("authorization") ?? "",
    )?.[1];
    if (!token) return unauthorized(res);
    let id;
    try {
      const { payload } = await jwtVerify(token, key(env), {
        algorithms: ["HS256"],
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        requiredClaims: ["exp", "sub", "iat"],
        maxTokenAge: env.JWT_EXPIRES_IN,
      });
      id = payload.sub;
      if (!id || !/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
        return unauthorized(res);
    } catch {
      return unauthorized(res);
    }
    const user = await db.user.findUnique({
      where: { id },
      select: publicFields,
    });
    if (!user) return unauthorized(res);
    res.locals.user = user;
    next();
  };
}
export function authorize(...roles: Role[]): RequestHandler {
  return (_req, res, next) => {
    if (!res.locals.user) return unauthorized(res);
    if (!roles.includes(res.locals.user.role))
      return reject(res, 403, "FORBIDDEN", "Insufficient permissions.");
    next();
  };
}
// One atomic counter with a finite TTL. Rejections never extend the window.
const counter = `local n=redis.call('INCR',KEYS[1])
if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end
return {n,redis.call('TTL',KEYS[1])}`;
export async function authRouter(env: Config, { db, redis }: Services) {
  const router = Router();
  const dummy = await hash(randomUUID());
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  for (const mode of ["signup", "login"] as const) {
    router.post("/" + mode, async (req, res) => {
      const limit = mode === "signup" ? env.SIGNUP_LIMIT : env.LOGIN_LIMIT;
      try {
        const schema =
          new URL(env.DATABASE_URL).searchParams.get("schema") ?? "public";
        const [count, ttl] = (await redis.eval(
          counter,
          1,
          "pitchpulse:" + schema + ":" + mode + ":" + req.ip,
          env.AUTH_WINDOW_SECONDS,
        )) as number[];
        if (count > limit) {
          res.set("Retry-After", String(Math.max(ttl, 1)));
          return reject(
            res,
            429,
            "RATE_LIMIT",
            "Too many attempts. Please try again later.",
          );
        }
      } catch {
        return reject(
          res,
          503,
          "UNAVAILABLE",
          "Authentication temporarily unavailable.",
        );
      }
      const parsed = (mode === "signup" ? signup : credentials).safeParse(
        req.body,
      );
      if (!parsed.success)
        return reject(
          res,
          400,
          "INVALID_INPUT",
          "Check your email and password (8–128 characters) and required fields.",
        );
      const { email, password } = parsed.data;
      let user;
      if ("name" in parsed.data && typeof parsed.data.name === "string") {
        try {
          user = await db.user.create({
            data: {
              name: parsed.data.name,
              email,
              passwordHash: await hash(password),
              role: "FAN",
            },
            select: publicFields,
          });
        } catch (err) {
          if (duplicate(err))
            return reject(
              res,
              409,
              "DUPLICATE_EMAIL",
              "Email already registered.",
            );
          throw err;
        }
      } else {
        const account = await db.user.findUnique({
          where: { email },
          select: { ...publicFields, passwordHash: true },
        });
        const valid = await argon.verify(
          account?.passwordHash ?? dummy,
          password,
        );
        if (!account || !valid)
          return reject(
            res,
            401,
            "INVALID_CREDENTIALS",
            "Incorrect email or password.",
          );
        const { id, name, role } = account;
        user = { id, name, role, email };
      }
      const token = await new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(user.id)
        .setIssuer(env.JWT_ISSUER)
        .setAudience(env.JWT_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(Math.floor(Date.now() / 1000) + env.JWT_EXPIRES_IN)
        .sign(key(env));
      res.status(mode === "signup" ? 201 : 200).json({ token, user });
    });
  }
  router.get("/me", authenticate(env, db), (_req, res) => {
    res.json({ user: res.locals.user });
  });
  return router;
}
