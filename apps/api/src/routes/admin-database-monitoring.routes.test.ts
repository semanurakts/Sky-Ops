
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  createSession,
  SESSION_COOKIE_NAME,
} from "../services/session.service.js";

type TestRole = "SYSTEM_ADMIN" | "STAFF";

interface TestAccount {
  id: string;
  cookie: string;
  token: string;
}

interface DatabaseMonitoringResponse {
  status: "healthy" | "degraded" | "unavailable";
  checkedAt: string;
  database: {
    status: "connected" | "disconnected";
    name: string | null;
    postgresVersion: string | null;
    databaseSizeBytes: string | null;
    totalConnections: number | null;
    activeConnections: number | null;
    maxConnections: number | null;
    responseTimeMs: number | null;
  };
  migrations: {
    status: "up_to_date" | "pending" | "failed" | "unavailable";
    localCount: number | null;
    appliedCount: number | null;
    pendingCount: number | null;
    failedCount: number | null;
    rolledBackCount: number | null;
    latestApplied: {
      name: string;
      finishedAt: string;
    } | null;
    recent: Array<{
      name: string;
      status: "applied" | "failed" | "rolled_back";
      startedAt: string;
      finishedAt: string | null;
      appliedStepsCount: number;
    }>;
    error: string | null;
  };
  backup: {
    status: "not_configured";
    message: string;
  };
  errors: {
    database: string | null;
    migrations: string | null;
  };
}

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let admin: TestAccount;
let staff: TestAccount;

const createdUserIds: string[] = [];

async function createTestAccount(
  role: TestRole,
): Promise<TestAccount> {
  const email = `${role.toLowerCase()}-database-monitoring-${randomUUID()}@example.test`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "integration-test-unused",
      role,
      isActive: true,
    },
    select: { id: true },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  return {
    id: user.id,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
    token: session.token,
  };
}

interface RequestOptions {
  method?: string;
  cookie?: string;
}

async function requestAdmin(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (options.cookie) {
    headers.Cookie = options.cookie;
  }

  return fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
  });
}

before(async () => {
  admin = await createTestAccount("SYSTEM_ADMIN");
  staff = await createTestAccount("STAFF");

  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Could not determine test server address.");
  }

  baseUrl = `http://127.0.0.1:${(address as AddressInfo).port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({
      where: {
        id: { in: createdUserIds },
      },
    });
  }

  await prisma.$disconnect();
});

// --------------------------------------------------
// Access control
// --------------------------------------------------

test("Unauthenticated users cannot access database monitoring", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
  );

  assert.equal(response.status, 401);
});

test("STAFF users cannot access database monitoring", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
    { cookie: staff.cookie },
  );

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Database monitoring response
// --------------------------------------------------

test("SYSTEM_ADMIN can view PostgreSQL monitoring details", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data =
    (await response.json()) as DatabaseMonitoringResponse;

  assert.equal(data.status, "healthy");
  assert.ok(!Number.isNaN(Date.parse(data.checkedAt)));

  assert.equal(data.database.status, "connected");
  assert.ok(data.database.name);
  assert.ok(data.database.postgresVersion);

  assert.ok(
    data.database.databaseSizeBytes !== null &&
      /^\d+$/.test(data.database.databaseSizeBytes),
  );

  assert.ok(
    data.database.totalConnections !== null &&
      data.database.totalConnections >= 0,
  );

  assert.ok(
    data.database.activeConnections !== null &&
      data.database.activeConnections >= 0,
  );

  assert.ok(
    data.database.maxConnections !== null &&
      data.database.maxConnections > 0,
  );

  assert.ok(
    data.database.responseTimeMs !== null &&
      data.database.responseTimeMs >= 0,
  );
});

// --------------------------------------------------
// Migration monitoring
// --------------------------------------------------

test("Migration monitoring reports the current migration state", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data =
    (await response.json()) as DatabaseMonitoringResponse;

  assert.equal(data.migrations.status, "up_to_date");

  assert.ok(data.migrations.localCount !== null);
  assert.ok(data.migrations.appliedCount !== null);
  assert.equal(data.migrations.pendingCount, 0);
  assert.equal(data.migrations.failedCount, 0);

  assert.ok(data.migrations.rolledBackCount !== null);
  assert.ok(data.migrations.rolledBackCount >= 0);

  assert.ok(Array.isArray(data.migrations.recent));
  assert.ok(data.migrations.recent.length <= 10);

  if (data.migrations.latestApplied) {
    assert.ok(data.migrations.latestApplied.name);
    assert.ok(
      !Number.isNaN(
        Date.parse(data.migrations.latestApplied.finishedAt),
      ),
    );
  }
});

// --------------------------------------------------
// Backup monitoring
// --------------------------------------------------

test("Backup monitoring clearly reports missing repository automation", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data =
    (await response.json()) as DatabaseMonitoringResponse;

  assert.equal(data.backup.status, "not_configured");
  assert.ok(data.backup.message.length > 0);
});

// --------------------------------------------------
// Security
// --------------------------------------------------

test("Database monitoring response does not expose credentials or secrets", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const serialized = JSON.stringify(await response.json());

  assert.equal(serialized.includes(admin.token), false);
  assert.equal(serialized.includes(staff.token), false);
  assert.equal(serialized.includes("passwordHash"), false);
  assert.equal(serialized.includes("tokenHash"), false);
  assert.equal(serialized.includes("DATABASE_URL"), false);
  assert.equal(serialized.includes("connectionString"), false);
});

// --------------------------------------------------
// Read-only behavior
// --------------------------------------------------

test("Database monitoring endpoint does not support POST requests", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/database",
    {
      method: "POST",
      cookie: admin.cookie,
    },
  );

  assert.equal(response.status, 404);
});
