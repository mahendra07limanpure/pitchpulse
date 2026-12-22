import type { Router } from "express";
import express from "express";
import type { ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { pino } from "pino";
import { healthPath, healthResponse } from "@pitchpulse/shared";
export function createLogger(stream?: import("pino").DestinationStream) {
  const keys = [
    "password",
    "passwordHash",
    "JWT_SECRET",
    "GROQ_API_KEY",
    "ADMIN_PASSWORD",
    "Authorization",
    "token",
    "authorization",
    "cookie",
    "DATABASE_URL",
    "REDIS_URL",
    "secret",
    "apiKey",
  ];
  return pino(
    {
      redact: {
        paths: [
          ...keys,
          ...keys.map((k) => "*." + k),
          "req.headers.authorization",
          "req.headers.Authorization",
          "req.body",
          "req.headers.cookie",
        ],
        remove: true,
      },
    },
    stream,
  );
}
export function createApp(
  origins: string[],
  log = createLogger(),
  auth?: Router,
  matches?: Router,
) {
  const app = express();
  app.use(helmet(), cors({ origin: origins }), express.json({ limit: "16kb" }));
  app.get(healthPath, (_req, res) => res.status(200).json(healthResponse));
  if (matches) app.use("/api/matches", matches);
  if (auth) app.use("/api/auth", auth);
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Unknown endpoint" } });
  });
  const errors: ErrorRequestHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = [400, 413, 415].includes(err?.status) ? err.status : 500;
    log.warn({ status, method: req.method }, "Request failed");
    res.status(status).json({
      error: {
        code: status === 500 ? "INTERNAL" : "BAD_INPUT",
        message: "Request failed",
      },
    });
  };
  app.use(errors);
  return app;
}
