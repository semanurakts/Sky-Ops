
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

const trustedOrigin = "http://localhost:5173";

type TestRole = "SYSTEM_ADMIN" | "STAFF" | "PASSENGER";

interface TestAccount {
  id: string;
  email: string;
  cookie: string;
  sessionId: string;
  token: string;
}

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let admin: TestAccount;
let staff: TestAccount;
let singleTarget: TestAccount;
let bulkTarget: TestAccount;
let inactiveTarget: TestAccount;
let expiredTarget: TestAccount;
let revokedTarget: TestAccount;

let adminAdditionalSessionId = "";
let bulkAdditionalSessionId = "";

const createdUserIds: string[] = [];

async function createTestAccount(
  role: TestRole,
  isActive = true,
): Promise<TestAccount> {
  const email = `${role.toLowerCase()}-sessions-${randomUUID()}@example.test`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "integration-test-unused",
      role,
      isActive,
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

async function createAdditionalSession(userId: string): Promise<string> {
  const session = await createSession(userId);

  const storedSession = await prisma.session.findUnique({
    where: {
      tokenHash: hashSessionToken(session.token),
    },
    select: { id: true },
  });

  if (!storedSession) {
    throw new Error("Could not find the additional test session.");
  }

  return storedSession.id;
}

interface RequestOptions {
  method?: string;
  cookie?: string;
  origin?: string;
  body?: unknown;
}

async function requestAdmin(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (options.cookie) {
    headers.Cookie = options.cookie;
  }

  if (options.origin) {
    headers.Origin = options.origin;
  }

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  return fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });
}

before(async () => {
  admin = await createTestAccount("SYSTEM_ADMIN");
  staff = await createTestAccount("STAFF");
  singleTarget = await createTestAccount("PASSENGER");
  bulkTarget = await createTestAccount("STAFF");
  inactiveTarget = await createTestAccount("PASSENGER", false);
  expiredTarget = await createTestAccount("STAFF");
  revokedTarget = await createTestAccount("PASSENGER");

  adminAdditionalSessionId = await createAdditionalSession(admin.id);
  bulkAdditionalSessionId = await createAdditionalSession(bulkTarget.id);

  await prisma.session.update({
    where: { id: expiredTarget.sessionId },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });

  await prisma.session.update({
    where: { id: revokedTarget.sessionId },
    data: { revokedAt: new Date() },
  });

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

  // Delete only test users. Their sessions are removed by the
  // existing User-to-Session cascade relation.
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

test("Unauthenticated users cannot list sessions", async () => {
  const response = await requestAdmin("/admin/sessions");

  assert.equal(response.status, 401);
});

test("STAFF users cannot list sessions", async () => {
  const response = await requestAdmin("/admin/sessions", {
    cookie: staff.cookie,
  });

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can list sessions without exposing tokens or hashes", async () => {
  const response = await requestAdmin(
    `/admin/sessions?userId=${staff.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as {
    sessions: Array<{
      id: string;
      userId: string;
      status: string;
      isCurrent: boolean;
    }>;
    pagination: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };

  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].userId, staff.id);
  assert.equal(data.sessions[0].status, "ACTIVE");
  assert.equal(data.sessions[0].isCurrent, false);
  assert.equal(data.pagination.total, 1);

  const serialized = JSON.stringify(data);
  assert.equal(serialized.includes("tokenHash"), false);
  assert.equal(serialized.includes(staff.token), false);
});

test("Session list identifies the current administrator session", async () => {
  const response = await requestAdmin(
    `/admin/sessions?userId=${admin.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: Array<{ id: string; isCurrent: boolean }>;
  };

  const current = data.sessions.find(
    (session) => session.id === admin.sessionId,
  );

  assert.ok(current);
  assert.equal(current.isCurrent, true);
});

test("Invalid session status is rejected", async () => {
  const response = await requestAdmin(
    "/admin/sessions?status=UNKNOWN",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 400);
});

test("Invalid pagination values are rejected", async () => {
  const response = await requestAdmin(
    "/admin/sessions?page=0&pageSize=20",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 400);
});

test("Session list supports pagination", async () => {
  const response = await requestAdmin(
    `/admin/sessions?userId=${admin.id}&page=1&pageSize=1`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: unknown[];
    pagination: {
      page: number;
      pageSize: number;
      total: number;
    };
  };

  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.pageSize, 1);
  assert.equal(data.sessions.length, 1);
  assert.equal(data.pagination.total, 2);
});

// --------------------------------------------------
// Session status filters
// --------------------------------------------------

test("ACTIVE filter returns active sessions", async () => {
  const response = await requestAdmin(
    `/admin/sessions?status=ACTIVE&userId=${staff.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: Array<{ status: string }>;
  };

  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].status, "ACTIVE");
});

test("EXPIRED filter returns expired sessions", async () => {
  const response = await requestAdmin(
    `/admin/sessions?status=EXPIRED&userId=${expiredTarget.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: Array<{ status: string }>;
  };

  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].status, "EXPIRED");
});

test("REVOKED filter returns revoked sessions", async () => {
  const response = await requestAdmin(
    `/admin/sessions?status=REVOKED&userId=${revokedTarget.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: Array<{ status: string }>;
  };

  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].status, "REVOKED");
});

test("INACTIVE filter returns sessions of inactive accounts", async () => {
  const response = await requestAdmin(
    `/admin/sessions?status=INACTIVE&userId=${inactiveTarget.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: Array<{ status: string }>;
  };

  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].status, "INACTIVE");
});

test("ALL filter includes non-active session records", async () => {
  const response = await requestAdmin(
    `/admin/sessions?status=ALL&userId=${expiredTarget.id}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    sessions: Array<{ status: string }>;
  };

  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].status, "EXPIRED");
});

// --------------------------------------------------
// Session details
// --------------------------------------------------

test("SYSTEM_ADMIN can view a session detail", async () => {
  const response = await requestAdmin(
    `/admin/sessions/${staff.sessionId}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as {
    session: {
      id: string;
      userId: string;
      status: string;
    };
  };

  assert.equal(data.session.id, staff.sessionId);
  assert.equal(data.session.userId, staff.id);
  assert.equal(data.session.status, "ACTIVE");
  assert.equal(
    JSON.stringify(data).includes("tokenHash"),
    false,
  );
});

test("Invalid session IDs are rejected", async () => {
  const response = await requestAdmin(
    "/admin/sessions/not-a-uuid",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 400);
});

test("Unknown session IDs return 404", async () => {
  const response = await requestAdmin(
    `/admin/sessions/${randomUUID()}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 404);
});

// --------------------------------------------------
// Single session revocation
// --------------------------------------------------

test("SYSTEM_ADMIN cannot revoke the current session", async () => {
  const response = await requestAdmin(
    `/admin/sessions/${admin.sessionId}`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 403);

  const data = (await response.json()) as {
    error: { code: string };
  };

  assert.equal(data.error.code, "CURRENT_SESSION_PROTECTED");
});

test("Session revocation requires a trusted Origin", async () => {
  const response = await requestAdmin(
    `/admin/sessions/${singleTarget.sessionId}`,
    {
      method: "DELETE",
      cookie: admin.cookie,
    },
  );

  assert.equal(response.status, 403);

  const session = await prisma.session.findUnique({
    where: { id: singleTarget.sessionId },
    select: { revokedAt: true },
  });

  assert.ok(session);
  assert.equal(session.revokedAt, null);
});

test("SYSTEM_ADMIN can revoke another user's active session", async () => {
  const response = await requestAdmin(
    `/admin/sessions/${singleTarget.sessionId}`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    revoked: boolean;
    session: { status: string; id: string };
  };

  assert.equal(data.revoked, true);
  assert.equal(data.session.id, singleTarget.sessionId);
  assert.equal(data.session.status, "REVOKED");

  const session = await prisma.session.findUnique({
    where: { id: singleTarget.sessionId },
    select: { revokedAt: true },
  });

  assert.ok(session?.revokedAt);
const auditEntry = await prisma.auditLog.findFirst({
  where: {
    action: "SESSION_REVOKED",
    targetId: singleTarget.sessionId,
  },
  orderBy: {
    createdAt: "desc",
  },
});

assert.ok(auditEntry);

assert.equal(auditEntry.actorUserId, admin.id);
assert.equal(auditEntry.actorEmail, admin.email);
assert.equal(auditEntry.actorSessionId, admin.sessionId);

assert.equal(auditEntry.targetUserId, singleTarget.id);
assert.equal(auditEntry.targetUserEmail, singleTarget.email);

assert.equal(auditEntry.targetType, "SESSION");
assert.equal(auditEntry.targetId, singleTarget.sessionId);

const storedSession = await prisma.session.findUnique({
  where: { id: singleTarget.sessionId },
  select: {
    createdAt: true,
    expiresAt: true,
  },
});

assert.ok(storedSession);

assert.deepEqual(auditEntry.metadata, {
  sessionCreatedAt: storedSession.createdAt.toISOString(),
  sessionExpiresAt: storedSession.expiresAt.toISOString(),
});
});

test("Already revoked sessions cannot be revoked again", async () => {
  const response = await requestAdmin(
    `/admin/sessions/${singleTarget.sessionId}`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 409);
});

// --------------------------------------------------
// Revoke all sessions for a user
// --------------------------------------------------

test("Revoking own sessions preserves the current administrator session", async () => {
  const response = await requestAdmin(
    `/admin/users/${admin.id}/sessions`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    userId: string;
    revokedCount: number;
    currentSessionPreserved: boolean;
  };

  assert.equal(data.userId, admin.id);
  assert.equal(data.revokedCount, 1);
  assert.equal(data.currentSessionPreserved, true);

  const currentSession = await prisma.session.findUnique({
    where: { id: admin.sessionId },
    select: { revokedAt: true },
  });

  const additionalSession = await prisma.session.findUnique({
    where: { id: adminAdditionalSessionId },
    select: { revokedAt: true },
  });

  assert.ok(currentSession);
  assert.equal(currentSession.revokedAt, null);
  assert.ok(additionalSession?.revokedAt);
});

test("SYSTEM_ADMIN can revoke all active sessions of another user", async () => {
  const response = await requestAdmin(
    `/admin/users/${bulkTarget.id}/sessions`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    userId: string;
    revokedCount: number;
    currentSessionPreserved: boolean;
  };

  assert.equal(data.userId, bulkTarget.id);
  assert.equal(data.revokedCount, 2);
  assert.equal(data.currentSessionPreserved, false);

  const sessions = await prisma.session.findMany({
    where: { userId: bulkTarget.id },
    select: { revokedAt: true },
  });

  assert.equal(sessions.length, 2);
  assert.ok(sessions.every((session) => session.revokedAt !== null));
const auditEntry = await prisma.auditLog.findFirst({
  where: {
    action: "USER_SESSIONS_REVOKED",
    targetUserId: bulkTarget.id,
  },
  orderBy: {
    createdAt: "desc",
  },
});

assert.ok(auditEntry);

assert.equal(auditEntry.actorUserId, admin.id);
assert.equal(auditEntry.actorEmail, admin.email);
assert.equal(auditEntry.actorSessionId, admin.sessionId);

assert.equal(auditEntry.targetUserId, bulkTarget.id);
assert.equal(auditEntry.targetUserEmail, bulkTarget.email);

assert.equal(auditEntry.targetType, "USER");
assert.equal(auditEntry.targetId, bulkTarget.id);

assert.deepEqual(auditEntry.metadata, {
  revokedSessionCount: 2,
  currentSessionPreserved: false,
});
});

test("Bulk revocation does not revoke sessions of inactive accounts", async () => {
  const response = await requestAdmin(
    `/admin/users/${inactiveTarget.id}/sessions`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as {
    userId: string;
    revokedCount: number;
    currentSessionPreserved: boolean;
  };

  assert.equal(data.userId, inactiveTarget.id);
  assert.equal(data.revokedCount, 0);
  assert.equal(data.currentSessionPreserved, false);

  const session = await prisma.session.findUnique({
    where: { id: inactiveTarget.sessionId },
    select: { revokedAt: true },
  });

  assert.ok(session);
  assert.equal(session.revokedAt, null);
});

test("Invalid user IDs are rejected for bulk session revocation", async () => {
  const response = await requestAdmin(
    "/admin/users/not-a-uuid/sessions",
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 400);
});

test("Unknown users return 404 for bulk session revocation", async () => {
  const response = await requestAdmin(
    `/admin/users/${randomUUID()}/sessions`,
    {
      method: "DELETE",
      cookie: admin.cookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 404);
});
