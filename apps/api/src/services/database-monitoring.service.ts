
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

import { prisma } from "../lib/prisma.js";

type MigrationStatus =
  | "up_to_date"
  | "pending"
  | "failed"
  | "unavailable";

interface DatabaseMetadataRow {
  databaseName: string;
  postgresVersion: string;
  databaseSizeBytes: string;
  maxConnections: number;
  totalConnections: number;
  activeConnections: number;
}

interface PrismaMigrationRow {
  migration_name: string;
  started_at: Date;
  finished_at: Date | null;
  rolled_back_at: Date | null;
  applied_steps_count: number;
}

interface MigrationSummary {
  status: MigrationStatus;
  localCount: number;
  appliedCount: number;
  pendingCount: number;
  failedCount: number;
  rolledBackCount: number;
  latestApplied: {
    name: string;
    finishedAt: Date;
  } | null;
  recent: Array<{
    name: string;
    status: "applied" | "failed" | "rolled_back";
    startedAt: Date;
    finishedAt: Date | null;
    appliedStepsCount: number;
  }>;
}

const migrationsDirectory = fileURLToPath(
  new URL("../../prisma/migrations/", import.meta.url),
);

async function getMigrationSummary(): Promise<MigrationSummary> {
  const entries = await readdir(migrationsDirectory, {
    withFileTypes: true,
  });

  const localMigrations = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^\d{14}_/.test(entry.name),
    )
    .map((entry) => entry.name);

  const records = await prisma.$queryRaw<PrismaMigrationRow[]>`
    SELECT
      migration_name,
      started_at,
      finished_at,
      rolled_back_at,
      applied_steps_count
    FROM "_prisma_migrations"
    ORDER BY started_at DESC
  `;

  const appliedRecords = records.filter(
    (record) =>
      record.finished_at !== null &&
      record.rolled_back_at === null,
  );

  const failedRecords = records.filter(
    (record) =>
      record.finished_at === null &&
      record.rolled_back_at === null,
  );

  const rolledBackRecords = records.filter(
    (record) => record.rolled_back_at !== null,
  );

  const appliedNames = new Set(
    appliedRecords.map((record) => record.migration_name),
  );

  const pendingCount = localMigrations.filter(
    (name) => !appliedNames.has(name),
  ).length;

  let status: MigrationStatus = "up_to_date";

  if (failedRecords.length > 0) {
    status = "failed";
  } else if (pendingCount > 0) {
    status = "pending";
  }

  const latestAppliedRecord = [...appliedRecords].sort(
    (a, b) =>
      new Date(b.finished_at!).getTime() -
      new Date(a.finished_at!).getTime(),
  )[0];

  return {
    status,
    localCount: localMigrations.length,
    appliedCount: appliedRecords.length,
    pendingCount,
    failedCount: failedRecords.length,
    rolledBackCount: rolledBackRecords.length,
    latestApplied: latestAppliedRecord
      ? {
          name: latestAppliedRecord.migration_name,
          finishedAt: latestAppliedRecord.finished_at!,
        }
      : null,
    recent: records.slice(0, 10).map((record) => ({
      name: record.migration_name,
      status: record.rolled_back_at
        ? "rolled_back"
        : record.finished_at
          ? "applied"
          : "failed",
      startedAt: record.started_at,
      finishedAt: record.finished_at,
      appliedStepsCount: record.applied_steps_count,
    })),
  };
}

export async function getDatabaseMonitoringSnapshot() {
  const checkedAt = new Date().toISOString();
  const startedAt = performance.now();

  let database: DatabaseMetadataRow | null = null;
  let databaseResponseTimeMs: number | null = null;

  let databaseError: string | null = null;

  try {
    const rows = await prisma.$queryRaw<DatabaseMetadataRow[]>`
      SELECT
        current_database() AS "databaseName",
        current_setting('server_version') AS "postgresVersion",
        pg_database_size(current_database())::text AS "databaseSizeBytes",
        current_setting('max_connections')::int AS "maxConnections",
        (
          SELECT COUNT(*)::int
          FROM pg_stat_activity
          WHERE datname = current_database()
            AND pid <> pg_backend_pid()
        ) AS "totalConnections",
        (
          SELECT COUNT(*)::int
          FROM pg_stat_activity
          WHERE datname = current_database()
            AND state = 'active'
            AND pid <> pg_backend_pid()
        ) AS "activeConnections"
    `;

    database = rows[0] ?? null;

    if (!database) {
      throw new Error("Database metadata query returned no rows.");
    }

    databaseResponseTimeMs = Number(
      (performance.now() - startedAt).toFixed(2),
    );
  } catch {
    databaseError = "DATABASE_UNAVAILABLE";
  }

  let migrations: MigrationSummary | null = null;
  let migrationError: string | null = null;

  if (database) {
    try {
      migrations = await getMigrationSummary();
    } catch {
      migrationError = "MIGRATION_STATUS_UNAVAILABLE";
    }
  }

  const overallStatus =
    !database
      ? "unavailable"
      : migrationError || migrations?.status === "failed" || migrations?.status === "pending"
        ? "degraded"
        : "healthy";

  return {
    status: overallStatus,
    checkedAt,
    database: database
      ? {
          status: "connected",
          name: database.databaseName,
          postgresVersion: database.postgresVersion,
          databaseSizeBytes: database.databaseSizeBytes,
          totalConnections: database.totalConnections,
          activeConnections: database.activeConnections,
          maxConnections: database.maxConnections,
          responseTimeMs: databaseResponseTimeMs,
        }
      : {
          status: "disconnected",
          name: null,
          postgresVersion: null,
          databaseSizeBytes: null,
          totalConnections: null,
          activeConnections: null,
          maxConnections: null,
          responseTimeMs: null,
        },
    migrations: migrations
      ? {
          ...migrations,
          error: null,
        }
      : {
          status: "unavailable" as const,
          localCount: null,
          appliedCount: null,
          pendingCount: null,
          failedCount: null,
          rolledBackCount: null,
          latestApplied: null,
          recent: [],
          error: migrationError ?? databaseError,
        },
    backup: {
      status: "not_configured" as const,
      message:
        "No repository-managed PostgreSQL backup automation is configured.",
    },
    errors: {
      database: databaseError,
      migrations: migrationError,
    },
  };
}
