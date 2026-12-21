CREATE TYPE "Role" AS ENUM ('FAN', 'ADMIN');

CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'FAN',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "User_email_normalized" CHECK ("email" = lower(btrim("email"))),
  CONSTRAINT "User_name_nonempty" CHECK (length(btrim("name")) > 0)
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
