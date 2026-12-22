-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('SUBMITTED', 'LOCKED', 'SCORED', 'VOID');

-- AlterTable
ALTER TABLE "OutboxEvent" ALTER COLUMN "seq" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Prediction" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsId" TEXT NOT NULL,
    "matchCycle" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "bucket" TEXT NOT NULL,
    "status" "PredictionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "points" INTEGER NOT NULL DEFAULT 0,
    "actualRuns" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "scoredAt" TIMESTAMPTZ(3),

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Prediction_matchId_matchCycle_status_idx" ON "Prediction"("matchId", "matchCycle", "status");

-- CreateIndex
CREATE INDEX "Prediction_inningsId_over_status_idx" ON "Prediction"("inningsId", "over", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_userId_inningsId_over_key" ON "Prediction"("userId", "inningsId", "over");

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Prediction" ADD CHECK ("over" BETWEEN 1 AND 20 AND bucket IN ('0-5','6-10','11+') AND points IN (0,3,10));
