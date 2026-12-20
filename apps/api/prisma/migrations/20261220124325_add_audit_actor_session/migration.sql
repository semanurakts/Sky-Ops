-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "actorSessionId" UUID;

-- CreateIndex
CREATE INDEX "AuditLog_actorSessionId_createdAt_idx" ON "AuditLog"("actorSessionId", "createdAt");
