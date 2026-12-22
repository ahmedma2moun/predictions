-- CreateTable
CREATE TABLE "MatchChannel" (
    "id" SERIAL NOT NULL,
    "matchId" INTEGER NOT NULL,
    "countryCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchChannel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MatchChannel_matchId_countryCode_name_key" ON "MatchChannel"("matchId", "countryCode", "name");

-- AddForeignKey
ALTER TABLE "MatchChannel" ADD CONSTRAINT "MatchChannel_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
