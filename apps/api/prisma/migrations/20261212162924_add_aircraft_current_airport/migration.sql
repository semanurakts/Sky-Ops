-- AlterTable
ALTER TABLE "Aircraft" ADD COLUMN     "currentAirportId" VARCHAR(20);

-- CreateIndex
CREATE INDEX "Aircraft_currentAirportId_idx" ON "Aircraft"("currentAirportId");

-- AddForeignKey
ALTER TABLE "Aircraft" ADD CONSTRAINT "Aircraft_currentAirportId_fkey" FOREIGN KEY ("currentAirportId") REFERENCES "Airport"("id") ON DELETE SET NULL ON UPDATE CASCADE;
