
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { prisma } from "../lib/prisma.js";
import {
  logSystemInfo,
  logSystemWarn,
  logSystemError,
  getSystemLogRetentionDays,
  pruneExpiredSystemLogs,
} from "./system-logger.service.js";

const createdRequestIds: string[] = [];

function createTestRequestId(): string {
  const requestId = `system-logs-test-${randomUUID()}`;
  createdRequestIds.push(requestId);
  return requestId;
}

before(async () => {
  await prisma.$connect();
});

after(async () => {
  if (createdRequestIds.length > 0) {
    await prisma.systemLog.deleteMany({
      where: {
        requestId: {
          in: createdRequestIds,
        },
      },
    });
  }

  await prisma.$disconnect();
});

// --------------------------------------------------
// Log levels
// --------------------------------------------------

test("System logger persists INFO, WARN and ERROR records", async () => {
  const requestId = createTestRequestId();

  await logSystemInfo(
    "SYSTEM_LOG_TEST",
    "Information test event",
    { requestId },
  );

  await logSystemWarn(
    "SYSTEM_LOG_TEST",
    "Warning test event",
    { requestId },
  );

  await logSystemError(
    "SYSTEM_LOG_TEST",
    "Error test event",
    { requestId },
  );

  const records = await prisma.systemLog.findMany({
    where: { requestId },
    orderBy: { createdAt: "asc" },
  });

  assert.equal(records.length, 3);

  assert.deepEqual(
    records.map((record) => record.level),
    ["INFO", "WARN", "ERROR"],
  );

  assert.ok(
    records.every(
      (record) => record.source === "SYSTEM_LOG_TEST",
    ),
  );

  assert.ok(
    records.every(
      (record) => record.id && record.createdAt instanceof Date,
    ),
  );
});

// --------------------------------------------------
// Request context
// --------------------------------------------------

test("System logger stores HTTP request context", async () => {
  const requestId = createTestRequestId();

  await logSystemError(
    "API",
    "Request processing failed",
    {
      requestId,
      method: "POST",
      path: "/api/test",
      statusCode: 500,
      durationMs: 125.45,
      metadata: {
        operation: "integration-test",
      },
    },
  );

  const record = await prisma.systemLog.findFirst({
    where: { requestId },
  });

  assert.ok(record);

  assert.equal(record.method, "POST");
  assert.equal(record.path, "/api/test");
  assert.equal(record.statusCode, 500);
  assert.equal(record.durationMs, 125.45);

  assert.deepEqual(record.metadata, {
    operation: "integration-test",
  });
});

// --------------------------------------------------
// Sensitive data protection
// --------------------------------------------------

test("System logger redacts secrets from messages and metadata", async () => {
  const requestId = createTestRequestId();

  await logSystemError(
    "AUTHENTICATION",
    [
      "Login failed",
      "password=plain-password-secret",
      "Bearer test-bearer-secret-123456",
      "DATABASE_URL=postgres://admin:db-password-secret@localhost:5432/skyops",
    ].join(" "),
    {
      requestId,
      method: "POST",
      path: "/auth/login?token=query-token-secret",
      statusCode: 500,
      metadata: {
        password: "metadata-password-secret",
        nested: {
          accessToken: "access-token-secret",
          refreshToken: "refresh-token-secret",
          safeLabel: "preserved-value",
        },
        connectionString:
          "postgresql://dbuser:db-password@localhost/skyops",
        safeValue: "safe-metadata-value",
      },
    },
  );

  const record = await prisma.systemLog.findFirst({
    where: { requestId },
  });

  assert.ok(record);

  const serialized = JSON.stringify({
    message: record.message,
    path: record.path,
    metadata: record.metadata,
  });

  const secrets = [
    "plain-password-secret",
    "test-bearer-secret-123456",
    "db-password-secret",
    "query-token-secret",
    "metadata-password-secret",
    "access-token-secret",
    "refresh-token-secret",
    "dbuser",
  ];

  for (const secret of secrets) {
    assert.equal(
      serialized.includes(secret),
      false,
      `Sensitive value leaked into log: ${secret}`,
    );
  }

  assert.ok(serialized.includes("preserved-value"));
  assert.ok(serialized.includes("safe-metadata-value"));
  assert.ok(serialized.includes("[REDACTED]"));
});

// --------------------------------------------------
// Nested and circular metadata
// --------------------------------------------------

test("System logger safely handles circular metadata", async () => {
  const requestId = createTestRequestId();

  const metadata: Record<string, unknown> = {
    operation: "circular-metadata-test",
  };

  metadata.self = metadata;

  await logSystemWarn(
    "SYSTEM_LOG_TEST",
    "Circular metadata test",
    {
      requestId,
      metadata,
    },
  );

  const record = await prisma.systemLog.findFirst({
    where: { requestId },
  });

  assert.ok(record);

  const storedMetadata = record.metadata as Record<
    string,
    unknown
  >;

  assert.equal(
    storedMetadata.operation,
    "circular-metadata-test",
  );

  assert.equal(storedMetadata.self, "[Circular]");
});

// --------------------------------------------------
// Input limits
// --------------------------------------------------

test("System logger limits source and message lengths", async () => {
  const requestId = createTestRequestId();

  await logSystemInfo(
    "S".repeat(200),
    "M".repeat(5000),
    { requestId },
  );

  const record = await prisma.systemLog.findFirst({
    where: { requestId },
  });

  assert.ok(record);

  assert.equal(record.source.length, 120);
  assert.equal(record.message.length, 4000);
});

test("System log retention defaults to 90 days and validates configuration", () => {
  const original = process.env.SYSTEM_LOG_RETENTION_DAYS;

  try {
    delete process.env.SYSTEM_LOG_RETENTION_DAYS;
    assert.equal(getSystemLogRetentionDays(), 90);

    process.env.SYSTEM_LOG_RETENTION_DAYS = "30";
    assert.equal(getSystemLogRetentionDays(), 30);

    process.env.SYSTEM_LOG_RETENTION_DAYS = "0";
    assert.equal(getSystemLogRetentionDays(), 90);

    process.env.SYSTEM_LOG_RETENTION_DAYS = "3651";
    assert.equal(getSystemLogRetentionDays(), 90);

    process.env.SYSTEM_LOG_RETENTION_DAYS = "invalid";
    assert.equal(getSystemLogRetentionDays(), 90);
  } finally {
    if (original === undefined) {
      delete process.env.SYSTEM_LOG_RETENTION_DAYS;
    } else {
      process.env.SYSTEM_LOG_RETENTION_DAYS = original;
    }
  }
});

test("System log retention removes expired records and preserves newer records", async () => {
  const expiredRequestId = `retention-expired-${randomUUID()}`;
  const retainedRequestId = `retention-retained-${randomUUID()}`;

  createdRequestIds.push(expiredRequestId, retainedRequestId);

  const now = new Date("2000-01-03T00:00:00.000Z");

  await prisma.systemLog.create({
    data: {
      level: "INFO",
      source: "RETENTION_TEST",
      message: "Expired test record",
      requestId: expiredRequestId,
      createdAt: new Date("2000-01-01T00:00:00.000Z"),
    },
  });

  await prisma.systemLog.create({
    data: {
      level: "INFO",
      source: "RETENTION_TEST",
      message: "Retained test record",
      requestId: retainedRequestId,
      createdAt: new Date("2000-01-02T00:00:00.000Z"),
    },
  });

  const deletedCount = await pruneExpiredSystemLogs({
    now,
    retentionDays: 1,
  });

  assert.equal(deletedCount, 1);

  const expiredCount = await prisma.systemLog.count({
    where: { requestId: expiredRequestId },
  });

  const retainedCount = await prisma.systemLog.count({
    where: { requestId: retainedRequestId },
  });

  assert.equal(expiredCount, 0);
  assert.equal(retainedCount, 1);
});

test("System log retention rejects invalid cleanup parameters", async () => {
  await assert.rejects(
    () => pruneExpiredSystemLogs({ retentionDays: 0 }),
    /Invalid system log retention period/,
  );

  await assert.rejects(
    () => pruneExpiredSystemLogs({ retentionDays: 3651 }),
    /Invalid system log retention period/,
  );

  await assert.rejects(
    () => pruneExpiredSystemLogs({ now: new Date("invalid") }),
    /Invalid system log cleanup date/,
  );
});
