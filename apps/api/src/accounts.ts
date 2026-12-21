import { z } from "zod";
import argon from "argon2";
import { Prisma, type PrismaClient } from "@prisma/client";
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z
  .string()
  .min(8)
  .max(128)
  .refine((s) => s.isWellFormed());
export const credentials = z.object({ email, password });
export const signup = credentials.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((s) => s.isWellFormed() && !s.includes("\0")),
});
export const publicFields = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;
export function hash(value: string) {
  return argon.hash(value, {
    type: argon.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
export function duplicate(err: unknown) {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}
export async function provision(db: PrismaClient, input: NodeJS.ProcessEnv) {
  const account = credentials
    .extend({ password: password.min(16) })
    .safeParse({ email: input.ADMIN_EMAIL, password: input.ADMIN_PASSWORD });
  if (!account.success) throw Error("Invalid administrator credentials");
  const { email, password: secret } = account.data;
  const passwordHash = await hash(secret);
  const user = await db.user.upsert({
    where: { email },
    update: {},
    create: { email, name: "Administrator", passwordHash, role: "ADMIN" },
    select: { role: true },
  });
  if (user.role !== "ADMIN") throw Error("Cannot promote a fan");
}
