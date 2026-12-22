-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LIVE',
    "teamA" TEXT NOT NULL,
    "teamB" TEXT NOT NULL,
    "currentMatchCycle" INTEGER NOT NULL DEFAULT 1,
    "currentInnings" INTEGER NOT NULL DEFAULT 1,
    "lastSequence" INTEGER NOT NULL DEFAULT 0,
    "oversPerInnings" INTEGER NOT NULL DEFAULT 20,
    "nextDeliveryAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastDeliveryAt" TIMESTAMPTZ(3),
    "result" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "battingOrder" INTEGER NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "matchCycle" INTEGER NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "bowlingTeam" TEXT NOT NULL,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "strikerId" TEXT NOT NULL,
    "nonStrikerId" TEXT NOT NULL,
    "currentBowlerId" TEXT NOT NULL,
    "freeHit" BOOLEAN NOT NULL DEFAULT false,
    "targetRuns" INTEGER,
    "startSequence" INTEGER NOT NULL,
    "endSequence" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'LIVE',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ball" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsId" TEXT NOT NULL,
    "matchCycle" INTEGER NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "ballNumber" INTEGER NOT NULL,
    "strikerId" TEXT NOT NULL,
    "nonStrikerId" TEXT NOT NULL,
    "bowlerId" TEXT NOT NULL,
    "batsmanRuns" INTEGER NOT NULL,
    "extraRuns" INTEGER NOT NULL,
    "extraType" TEXT,
    "totalRuns" INTEGER NOT NULL,
    "isLegal" BOOLEAN NOT NULL,
    "isWicket" BOOLEAN NOT NULL,
    "dismissedPlayerId" TEXT,
    "dismissalType" TEXT,
    "score" JSONB NOT NULL,
    "commentaryStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "commentary" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Player_matchId_team_battingOrder_key" ON "Player"("matchId", "team", "battingOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_matchId_matchCycle_inningsNumber_key" ON "Innings"("matchId", "matchCycle", "inningsNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_id_matchId_matchCycle_inningsNumber_key" ON "Innings"("id", "matchId", "matchCycle", "inningsNumber");

-- CreateIndex
CREATE INDEX "Ball_inningsId_over_seq_idx" ON "Ball"("inningsId", "over", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "Ball_matchId_seq_key" ON "Ball"("matchId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_eventKey_key" ON "OutboxEvent"("eventKey");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_nextAttemptAt_idx" ON "OutboxEvent"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_matchId_seq_idx" ON "OutboxEvent"("matchId", "seq");

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_inningsId_matchId_matchCycle_inningsNumber_fkey" FOREIGN KEY ("inningsId", "matchId", "matchCycle", "inningsNumber") REFERENCES "Innings"("id", "matchId", "matchCycle", "inningsNumber") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Match" ADD CHECK ("lastSequence">=0 AND "currentMatchCycle">0 AND "currentInnings" IN (1,2) AND "oversPerInnings"=20);
ALTER TABLE "Player" ADD CHECK ("battingOrder" BETWEEN 1 AND 11);
ALTER TABLE "Innings" ADD CHECK ("legalBalls" BETWEEN 0 AND 120 AND wickets BETWEEN 0 AND 10 AND "totalRuns">=0 AND "inningsNumber" IN (1,2) AND "strikerId"<>"nonStrikerId");
ALTER TABLE "Ball" ADD CHECK (seq>0 AND "over" BETWEEN 1 AND 20 AND "ballNumber" BETWEEN 1 AND 6 AND "totalRuns"="batsmanRuns"+"extraRuns" AND "extraRuns">=0 AND "batsmanRuns">=0 AND "isLegal"=("extraType" IS NULL));
ALTER TABLE "OutboxEvent" ADD CHECK (status IN ('PENDING','CLAIMED','PUBLISHED') AND "retryCount">=0);
