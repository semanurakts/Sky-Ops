import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  createSession,
  hashSessionToken,
  SESSION_COOKIE_NAME,
} from "../services/session.service.js";

type TestRole = "SYSTEM_ADMIN" | "STAFF";

type TestAuditAction =
  | "USER_CREATED"
  | "USER_ROLE_CHANGED"
  | "USER_ACTIVATED"
  | "USER_DEACTIVATED"
  | "SESSION_REVOKED"
  | "USER_SESSIONS_REVOKED";

interface TestAccount {
  id: string;
  email: string;
  cookie: string;
  sessionId: string;
  token: string;
}

interface AuditFixture {
  id: string;
  targetUserId: string;
  action: TestAuditAction;
  createdAt: Date;
}

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let admin: TestAccount;
let staff: TestAccount;

let targetUserIdA: string;
let targetUserIdB: string;

let seededLogs: AuditFixture[] = [];

const createdUserIds: string[] = [];

async function createTestAccount(
  role: TestRole,
): Promise<TestAccount> {
  const email =
    `${role.toLowerCase()}-audit-${randomUUID()}@example.test`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "integration-test-unused",
      role,
      isActive: true,
    },
    select: {
      id: true,
      email: true,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  const storedSession = await prisma.session.findUnique({
    where: {
      tokenHash: hashSessionToken(session.token),
    },
    select: { id: true },
  });

  if (!storedSession) {
    throw new Error("Could not find the created test session.");
  }

  return {
    id: user.id,
    email: user.email,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
    sessionId: storedSession.id,
    token: session.token,
  };
}

async function createAuditRecord(
  action: TestAuditAction,
  targetUserId: string,
  createdAt: Date,
): Promise<AuditFixture> {
  const targetType =
    action === "SESSION_REVOKED" ? "SESSION" : "USER";

  const record = await prisma.auditLog.create({
    data: {
      actorUserId: admin.id,
      actorEmail: admin.email,
      actorSessionId: admin.sessionId,
      targetUserId,
      targetUserEmail: `target-${targetUserId}@example.test`,
      action,
      targetType,
      targetId: randomUUID(),
      metadata: {
        testRecord: action,
      },
      createdAt,
    },
    select: {
      id: true,
      targetUserId: true,
      action: true,
      createdAt: true,
    },
  });

  return {
    id: record.id,
    targetUserId: record.targetUserId,
    action: record.action,
    createdAt: record.createdAt,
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

  targetUserIdA = randomUUID();
  targetUserIdB = randomUUID();

  const now = Date.now();

  seededLogs = [
    await createAuditRecord(
      "USER_CREATED",
      targetUserIdA,
      new Date(now - 180_000),
    ),
    await createAuditRecord(
      "USER_ROLE_CHANGED",
      targetUserIdA,
      new Date(now - 120_000),
    ),
    await createAuditRecord(
      "SESSION_REVOKED",
      targetUserIdB,
      new Date(now - 60_000),
    ),
  ];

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

  // Audit records are intentionally immutable and are not deleted.
  // Only test users are removed.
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

test("Unauthenticated users cannot list audit logs", async () => {
  const response = await requestAdmin("/admin/audit-logs");

  assert.equal(response.status, 401);
});

test("STAFF users cannot list audit logs", async () => {
  const response = await requestAdmin("/admin/audit-logs", {
    cookie: staff.cookie,
  });

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Listing and pagination
// --------------------------------------------------

test("SYSTEM_ADMIN can list audit logs with pagination and descending order", async () => {
  const response = await requestAdmin(
    `/admin/audit-logs?actorUserId=${admin.id}&page=1&pageSize=2`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as {
    logs: Array<{
      id: string;
      actorUserId: string;
      actorEmail: string;
      actorSessionId: string | null;
      targetUserId: string;
      targetUserEmail: string;
      action: string;
      targetType: string;
      targetId: string;
      metadata: Record<string, unknown> | null;
      createdAt: string;
    }>;
    pagination: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };

  assert.equal(data.logs.length, 2);
  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.pageSize, 2);
  assert.equal(data.pagination.total, 3);
  assert.equal(data.pagination.totalPages, 2);

  assert.deepEqual(
    data.logs.map((log) => log.id),
    [seededLogs[2].id, seededLogs[1].id],
  );

  assert.equal(data.logs[0].actorUserId, admin.id);
  assert.equal(data.logs[0].actorEmail, admin.email);
  assert.equal(data.logs[0].actorSessionId, admin.sessionId);
  assert.equal(data.logs[0].targetUserId, targetUserIdB);
  assert.equal(data.logs[0].action, "SESSION_REVOKED");

  const serialized = JSON.stringify(data);

  assert.equal(serialized.includes(admin.token), false);
  assert.equal(serialized.includes("passwordHash"), false);
  assert.equal(serialized.includes("tokenHash"), false);
});

test("Audit log pagination returns the second page", async () => {
  const response = await requestAdmin(
    `/admin/audit-logs?actorUserId=${admin.id}&page=2&pageSize=2`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    logs: Array<{ id: string }>;
    pagination: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };

  assert.equal(data.logs.length, 1);
  assert.equal(data.logs[0].id, seededLogs[0].id);
  assert.equal(data.pagination.page, 2);
  assert.equal(data.pagination.totalPages, 2);
});

// --------------------------------------------------
// Filters
// --------------------------------------------------

test("Audit logs can be filtered by action", async () => {
  const response = await requestAdmin(
    `/admin/audit-logs?actorUserId=${admin.id}&action=USER_CREATED`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    logs: Array<{ action: string; id: string }>;
    pagination: { total: number };
  };

  assert.equal(data.pagination.total, 1);
  assert.equal(data.logs[0].action, "USER_CREATED");
  assert.equal(data.logs[0].id, seededLogs[0].id);
});

test("Audit logs can be filtered by target user", async () => {
  const response = await requestAdmin(
    `/admin/audit-logs?actorUserId=${admin.id}&targetUserId=${targetUserIdA}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    logs: Array<{ targetUserId: string }>;
    pagination: { total: number };
  };

  assert.equal(data.pagination.total, 2);
  assert.ok(
    data.logs.every((log) => log.targetUserId === targetUserIdA),
  );
});

test("Audit logs can be filtered by an inclusive date range", async () => {
  const record = seededLogs[1];
  const timestamp = encodeURIComponent(record.createdAt.toISOString());

  const response = await requestAdmin(
    `/admin/audit-logs?actorUserId=${admin.id}&from=${timestamp}&to=${timestamp}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    logs: Array<{ id: string }>;
    pagination: { total: number };
  };

  assert.equal(data.pagination.total, 1);
  assert.equal(data.logs[0].id, record.id);
});

// --------------------------------------------------
// Validation
// --------------------------------------------------

test("Invalid audit log filters and pagination are rejected", async () => {
  const invalidPaths = [
    "/admin/audit-logs?action=INVALID_ACTION",
    "/admin/audit-logs?actorUserId=invalid",
    "/admin/audit-logs?targetUserId=invalid",
    "/admin/audit-logs?from=not-a-date",
    "/admin/audit-logs?page=0",
    "/admin/audit-logs?pageSize=101",
  ];

  for (const path of invalidPaths) {
    const response = await requestAdmin(path, {
      cookie: admin.cookie,
    });

    assert.equal(
      response.status,
      400,
      `Expected 400 for ${path}, received ${response.status}`,
    );
  }
});

test("Audit log date range rejects a start date later than the end date", async () => {
  const from = encodeURIComponent(
    new Date(Date.now()).toISOString(),
  );

  const to = encodeURIComponent(
    new Date(Date.now() - 60_000).toISOString(),
  );

  const response = await requestAdmin(
    `/admin/audit-logs?from=${from}&to=${to}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 400);
});