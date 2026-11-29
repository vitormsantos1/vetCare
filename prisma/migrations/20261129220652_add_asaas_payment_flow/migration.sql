/*
  Warnings:

  - A unique constraint covering the columns `[asaas_customer_id]` on the table `guardians` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[asaas_payment_id]` on the table `payments` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "AppointmentStatus" ADD VALUE 'PENDING_PAYMENT';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "hold_expires_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "guardians" ADD COLUMN     "asaas_customer_id" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "asaas_payment_id" TEXT,
ADD COLUMN     "invoice_url" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "guardians_asaas_customer_id_key" ON "guardians"("asaas_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_asaas_payment_id_key" ON "payments"("asaas_payment_id");
