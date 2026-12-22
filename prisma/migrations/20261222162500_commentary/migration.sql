-- AlterTable
ALTER TABLE "Ball" ADD COLUMN     "commentaryAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "commentaryDue" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "commentaryLease" TEXT;

-- CreateIndex
CREATE INDEX "Ball_commentaryStatus_commentaryDue_idx" ON "Ball"("commentaryStatus", "commentaryDue");

