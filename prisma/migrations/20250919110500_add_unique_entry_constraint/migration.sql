/*
  Warnings:

  - A unique constraint covering the columns `[customerId,date,shift]` on the table `milkentry` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "milkentry_customerId_date_shift_key" ON "public"."milkentry"("customerId", "date", "shift");
