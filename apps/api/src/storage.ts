import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Redis } from "ioredis";
import type { Config } from "./config.js";
export function storage(env: Config) {
  const schema =
    new URL(env.DATABASE_URL).searchParams.get("schema") ?? "public";
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw Error("Invalid schema");
  const db = new PrismaClient({
    adapter: new PrismaPg(
      {
        connectionString: env.DATABASE_URL,
        options: "-c search_path=" + schema,
        max: 10,
        connectionTimeoutMillis: 4000,
      },
      {
        schema:
          new URL(env.DATABASE_URL).searchParams.get("schema") ?? "public",
      },
    ),
  });
  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    connectTimeout: 4000,
    retryStrategy: (attempt) => Math.min(5000, attempt * 250),
    enableOfflineQueue: false,
    commandTimeout: 2000,
    maxRetriesPerRequest: 1,
  });
  redis.on("error", () => {
    /* The awaited probe reports failure without exposing credentials. */
  });
  return {
    db,
    redis,
    async probe() {
      await redis.connect();
      const rows = await db.$queryRaw<
        { value: number }[]
      >`SELECT 1::int AS value`;
      return { postgres: rows[0]?.value, redis: await redis.ping() };
    },
    async close() {
      redis.disconnect();
      await db.$disconnect();
    },
  };
}
