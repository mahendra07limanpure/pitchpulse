import { defaults, weights } from "./cricket.js";
import { z } from "zod";
const http = z
  .url({ protocol: /^https?$/ })
  .refine((s) => URL.parse(s)?.origin === s);
const schema = z.object({
  SIMULATOR_ENABLED: z.enum(["true", "false"]).default("true"),
  SIMULATOR_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(2750)
    .default(2500),
  SIMULATOR_MATCH_ID: z.literal("demo").default("demo"),
  SIMULATOR_WEIGHTS: z
    .string()
    .transform((s) => s.split(",").map(Number))
    .pipe(weights)
    .default(defaults),
  WS_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(10000).default(500),
  WS_BUFFER_BYTES: z.coerce
    .number()
    .int()
    .min(2048)
    .max(8388608)
    .default(262144),
  WS_REPLAY_BATCH: z.coerce.number().int().min(1).max(512).default(64),
  WS_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  WS_MAX_PAYLOAD: z.coerce.number().int().min(64).max(65536).default(1024),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("openai/gpt-oss-20b"),
  AI_COMMENTARY_MODE: z
    .enum(["on_demand", "always_on", "disabled"])
    .default("on_demand"),
  AI_COMMENTARY_SESSION_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .max(1440)
    .default(10),
  AI_COMMENTARY_USER_DAILY_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .max(1440)
    .default(30),
  AI_ASK_USER_DAILY_LIMIT: z.coerce.number().int().positive().default(20),
  AI_RPM: z.coerce.number().int().positive().default(8),
  CHAT_LIMIT: z.coerce.number().int().positive().max(5).default(5),
  CHAT_WINDOW_MS: z.coerce.number().int().min(10000).default(10000),
  AI_DAILY_REQUESTS: z.coerce.number().int().nonnegative().default(0),
  AI_TIMEOUT_MS: z.coerce.number().int().min(100).max(6500).default(4500),
  AI_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(3),
  AI_BATCH_SIZE: z.coerce.number().int().min(1).max(6).default(3),
  AI_BATCH_WAIT_MS: z.coerce.number().int().min(0).max(30000).default(5500),
  AI_ATTEMPTS: z.coerce.number().int().min(1).max(6).default(3),
  JWT_SECRET: z
    .string()
    .regex(/^[a-f0-9]{64,128}$/i)
    .refine(
      (s) => new Set(s.toLowerCase()).size >= 12 && !/^(.{1,32})\1+$/.test(s),
    ),
  JWT_EXPIRES_IN: z.coerce.number().int().min(60).max(86400),
  JWT_ISSUER: z.string().trim().min(1),
  JWT_AUDIENCE: z.string().trim().min(1),
  AUTH_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600),
  LOGIN_LIMIT: z.coerce.number().int().positive().max(1000),
  SIGNUP_LIMIT: z.coerce.number().int().positive().max(1000),
  PORT: z.coerce.number().int().min(1).max(65535),
  NODE_ENV: z.enum(["development", "production", "test"]),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }),
  REDIS_CHANNEL: z
    .string()
    .regex(/^[\w:-]{1,80}$/)
    .default("pitchpulse:v1"),
  REDIS_URL: z.url({ protocol: /^rediss?$/, hostname: /.+/ }),
  CORS_ORIGINS: z
    .string()
    .transform((s) => s.split(",").map((v) => v.trim()))
    .pipe(z.array(http).min(1)),
});
export function config(input: NodeJS.ProcessEnv) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw Error(
      "Invalid environment fields: " +
        result.error.issues.map((i) => i.path[0]).join(", "),
    );
  const e = result.data;
  if (e.NODE_ENV === "production") {
    if (
      !e.CORS_ORIGINS.length ||
      e.CORS_ORIGINS.some((o) => !o.startsWith("https://"))
    )
      throw Error("Use HTTPS browser origins");
    if (e.AI_DAILY_REQUESTS > 0 && !e.GROQ_API_KEY)
      throw Error("Missing provider credential");
    if (
      !["localhost", "127.0.0.1", "redis"].includes(
        new URL(e.REDIS_URL).hostname,
      ) &&
      !e.REDIS_URL.startsWith("rediss:")
    )
      throw Error("Use TLS for remote Redis");
  }
  return e;
}
export type Config = ReturnType<typeof config>;
