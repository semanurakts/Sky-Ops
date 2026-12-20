-- CreateEnum
CREATE TYPE "SystemConfigurationValueType" AS ENUM ('INTEGER', 'BOOLEAN', 'STRING');

-- CreateTable
CREATE TABLE "SystemConfiguration" (
    "key" VARCHAR(120) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "valueType" "SystemConfigurationValueType" NOT NULL,
    "value" JSONB NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SystemConfiguration_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "SystemConfigurationHistory" (
    "id" UUID NOT NULL,
    "configurationKey" VARCHAR(120) NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB NOT NULL,
    "actorUserId" UUID NOT NULL,
    "actorEmail" VARCHAR(254) NOT NULL,
    "actorSessionId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemConfigurationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SystemConfiguration_category_key_idx" ON "SystemConfiguration"("category", "key");

-- CreateIndex
CREATE INDEX "SystemConfiguration_updatedAt_idx" ON "SystemConfiguration"("updatedAt");

-- CreateIndex
CREATE INDEX "SystemConfigurationHistory_configurationKey_createdAt_idx" ON "SystemConfigurationHistory"("configurationKey", "createdAt");

-- CreateIndex
CREATE INDEX "SystemConfigurationHistory_actorUserId_createdAt_idx" ON "SystemConfigurationHistory"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "SystemConfigurationHistory_createdAt_idx" ON "SystemConfigurationHistory"("createdAt");

-- AddForeignKey
ALTER TABLE "SystemConfigurationHistory" ADD CONSTRAINT "SystemConfigurationHistory_configurationKey_fkey" FOREIGN KEY ("configurationKey") REFERENCES "SystemConfiguration"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed safe, editable system configuration defaults.
INSERT INTO "SystemConfiguration"
    ("key", "category", "valueType", "value", "description", "createdAt", "updatedAt")
VALUES
    (
        'session.timeout_minutes',
        'security',
        'INTEGER',
        '480'::jsonb,
        'Session lifetime for newly created sessions, in minutes.',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    ),
    (
        'booking.hold_duration_minutes',
        'booking',
        'INTEGER',
        '15'::jsonb,
        'Seat and booking hold duration for new bookings, in minutes.',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    ),
    (
        'booking.max_passengers',
        'booking',
        'INTEGER',
        '9'::jsonb,
        'Maximum number of passengers allowed in a single booking.',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    );

-- Prevent modification or deletion of configuration history records.
CREATE OR REPLACE FUNCTION prevent_system_configuration_history_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'SystemConfigurationHistory records are immutable.';
    RETURN NULL;
END;
$$;

-- Block UPDATE and DELETE operations.
CREATE TRIGGER system_configuration_history_prevent_update_delete
BEFORE UPDATE OR DELETE ON "SystemConfigurationHistory"
FOR EACH ROW
EXECUTE FUNCTION prevent_system_configuration_history_mutation();

-- Block TRUNCATE operations.
CREATE TRIGGER system_configuration_history_prevent_truncate
BEFORE TRUNCATE ON "SystemConfigurationHistory"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_system_configuration_history_mutation();