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
  return result.data;
}
export type Config = ReturnType<typeof config>;
