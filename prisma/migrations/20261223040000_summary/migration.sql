ALTER TABLE "Innings"
 ADD COLUMN "summaryStatus" TEXT NOT NULL DEFAULT 'WAITING',
 ADD COLUMN "summaryAttempts" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "summaryLease" TEXT,
 ADD COLUMN "summaryDue" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ADD COLUMN "highlights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "Innings" SET "summaryStatus"='PENDING' WHERE status='COMPLETE';
CREATE INDEX "Innings_summaryStatus_summaryDue_idx" ON "Innings"("summaryStatus","summaryDue");
