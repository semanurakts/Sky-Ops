-- CreateTable
CREATE TABLE "PersonnelFatigueApproval" (
    "id" UUID NOT NULL,
    "flightId" VARCHAR(20) NOT NULL,
    "flightNo" VARCHAR(20) NOT NULL,
    "personnelId" VARCHAR(20) NOT NULL,
    "personnelName" VARCHAR(150) NOT NULL,
    "approverUserId" UUID NOT NULL,
    "approverEmail" VARCHAR(254) NOT NULL,
    "approverRole" "UserRole" NOT NULL,
    "approverSessionId" UUID NOT NULL,
    "approvedFatiguePoint" DOUBLE PRECISION NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonnelFatigueApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PersonnelFatigueApproval_flightId_personnelId_createdAt_idx" ON "PersonnelFatigueApproval"("flightId", "personnelId", "createdAt");

-- CreateIndex
CREATE INDEX "PersonnelFatigueApproval_personnelId_createdAt_idx" ON "PersonnelFatigueApproval"("personnelId", "createdAt");

-- CreateIndex
CREATE INDEX "PersonnelFatigueApproval_approverUserId_createdAt_idx" ON "PersonnelFatigueApproval"("approverUserId", "createdAt");

-- Prevent modification or deletion of fatigue approval records.
CREATE OR REPLACE FUNCTION prevent_personnel_fatigue_approval_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Personnel fatigue approval records are immutable.';
    RETURN NULL;
END;
$$;

-- Block UPDATE and DELETE operations.
CREATE TRIGGER personnel_fatigue_approval_prevent_update_delete
BEFORE UPDATE OR DELETE ON "PersonnelFatigueApproval"
FOR EACH ROW
EXECUTE FUNCTION prevent_personnel_fatigue_approval_mutation();

-- Block TRUNCATE operations.
CREATE TRIGGER personnel_fatigue_approval_prevent_truncate
BEFORE TRUNCATE ON "PersonnelFatigueApproval"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_personnel_fatigue_approval_mutation();