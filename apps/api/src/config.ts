import { z } from "zod";
const http = z
  .url({ protocol: /^https?$/ })
  .refine((s) => URL.parse(s)?.origin === s);
const schema = z.object({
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
