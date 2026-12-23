/*
  Warnings:

  - A unique constraint covering the columns `[personnelNumber]` on the table `Personnel` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Personnel" ADD COLUMN     "personnelNumber" SERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Personnel_personnelNumber_key" ON "Personnel"("personnelNumber");
