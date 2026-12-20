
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

const trustedOrigin = "http://localhost:5173";
const newAccountEmail = `admin-users-${randomUUID()}@example.test`;

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let adminId = "";
let adminCookie = "";
let staffCookie = "";
let passengerCookie = "";
let roleTargetId = "";
let roleTargetCookie = "";
let createdAccountId = "";

let creationPersonnelId = "";
let rolePersonnelId = "";

let adminEmail = "";
let staffEmail = "";
let passengerEmail = "";
let operationsAdminEmail = "";
let inactiveEmail = "";
let displayNameSearch = "";

let inactiveUserId = "";

const createdUserIds: string[] = [];
const createdPersonnelIds: string[] = [];

async function createTestUser(
  role: "SYSTEM_ADMIN" | "OPERATIONS_ADMIN" | "STAFF" | "PASSENGER",
): Promise<{ id: string; cookie: string; email: string }> {
  const email = `${role.toLowerCase()}-${randomUUID()}@example.test`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "integration-test-unused",
      role,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  return {
    id: user.id,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
    email,
  };
}

async function createTestPersonnel(): Promise<string> {
  const id = `TST${randomUUID().replace(/-/g, "").slice(0, 12)}`;

  await prisma.personnel.create({
    data: {
      id,
      name: "SkyOps Integration Test Personnel",
      role: "TEST ROLE",
    },
  });

  createdPersonnelIds.push(id);

  return id;
}

async function requestAdmin(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    body?: unknown;
    origin?: string;
  } = {},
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
  const admin = await createTestUser("SYSTEM_ADMIN");
adminId = admin.id;
adminCookie = admin.cookie;
adminEmail = admin.email;

const staff = await createTestUser("STAFF");
staffCookie = staff.cookie;
staffEmail = staff.email;

const passenger = await createTestUser("PASSENGER");
passengerCookie = passenger.cookie;
passengerEmail = passenger.email;

  const roleTarget = await createTestUser("PASSENGER");
  roleTargetId = roleTarget.id;
  roleTargetCookie = roleTarget.cookie;

const operationsAdmin = await createTestUser("OPERATIONS_ADMIN");
operationsAdminEmail = operationsAdmin.email;

const inactiveUser = await createTestUser("PASSENGER");
inactiveUserId = inactiveUser.id;
inactiveEmail = inactiveUser.email;

displayNameSearch = `Search-${randomUUID()}`;

await prisma.user.update({
  where: { id: staff.id },
  data: { displayName: displayNameSearch },
});

await prisma.user.update({
  where: { id: inactiveUser.id },
  data: { isActive: false },
});

  creationPersonnelId = await createTestPersonnel();
  rolePersonnelId = await createTestPersonnel();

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

  // Remove only records created by this test.
  await prisma.user.deleteMany({
    where: {
      OR: [
        { id: { in: createdUserIds } },
        { email: newAccountEmail },
      ],
    },
  });

  if (createdPersonnelIds.length > 0) {
    await prisma.personnel.deleteMany({
      where: {
        id: { in: createdPersonnelIds },
      },
    });
  }

  await prisma.$disconnect();
});

// --------------------------------------------------
// Access control
// --------------------------------------------------

test("Unauthenticated users cannot list admin users", async () => {
  const response = await requestAdmin("/admin/users");

  assert.equal(response.status, 401);
});

test("STAFF cannot list admin users", async () => {
  const response = await requestAdmin("/admin/users", {
    cookie: staffCookie,
  });

  assert.equal(response.status, 403);
});

test("PASSENGER cannot list admin users", async () => {
  const response = await requestAdmin("/admin/users", {
    cookie: passengerCookie,
  });

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can list users without exposing password hashes", async () => {
  const response = await requestAdmin("/admin/users", {
    cookie: adminCookie,
  });

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    users: Record<string, unknown>[];
  };

  assert.ok(Array.isArray(result.users));
  assert.ok(result.users.length > 0);

  for (const user of result.users) {
    assert.equal("passwordHash" in user, false);
  }
});

test("SYSTEM_ADMIN can search users by email", async () => {
  const response = await requestAdmin(
    `/admin/users?search=${encodeURIComponent(staffEmail.toUpperCase())}`,
    { cookie: adminCookie },
  );

  assert.equal(response.status, 200);

  const result = await response.json() as {
    users: { email: string }[];
  };

  assert.equal(result.users.length, 1);
  assert.equal(result.users[0].email, staffEmail);
});

test("SYSTEM_ADMIN can search users by display name", async () => {
  const response = await requestAdmin(
    `/admin/users?search=${encodeURIComponent(displayNameSearch)}`,
    { cookie: adminCookie },
  );

  assert.equal(response.status, 200);

  const result = await response.json() as {
    users: { email: string; displayName: string | null }[];
  };

  assert.equal(result.users.length, 1);
  assert.equal(result.users[0].email, staffEmail);
  assert.equal(result.users[0].displayName, displayNameSearch);
});

test("SYSTEM_ADMIN can filter users by all four roles", async () => {
  const roleAccounts = [
    { role: "SYSTEM_ADMIN", email: adminEmail },
    { role: "OPERATIONS_ADMIN", email: operationsAdminEmail },
    { role: "STAFF", email: staffEmail },
    { role: "PASSENGER", email: passengerEmail },
  ];

  for (const account of roleAccounts) {
    const response = await requestAdmin(
      `/admin/users?role=${account.role}&search=${encodeURIComponent(account.email)}`,
      { cookie: adminCookie },
    );

    assert.equal(response.status, 200);

    const result = await response.json() as {
      users: { email: string; role: string }[];
    };

    assert.equal(result.users.length, 1);
    assert.equal(result.users[0].role, account.role);
  }
});

test("SYSTEM_ADMIN can filter active and inactive accounts", async () => {
  const activeResponse = await requestAdmin(
    `/admin/users?status=ACTIVE&search=${encodeURIComponent(staffEmail)}`,
    { cookie: adminCookie },
  );

  assert.equal(activeResponse.status, 200);

  const activeResult = await activeResponse.json() as {
    users: { isActive: boolean }[];
  };

  assert.equal(activeResult.users.length, 1);
  assert.equal(activeResult.users[0].isActive, true);

  const inactiveResponse = await requestAdmin(
    `/admin/users?status=INACTIVE&search=${encodeURIComponent(inactiveEmail)}`,
    { cookie: adminCookie },
  );

  assert.equal(inactiveResponse.status, 200);

  const inactiveResult = await inactiveResponse.json() as {
    users: { isActive: boolean }[];
  };

  assert.equal(inactiveResult.users.length, 1);
  assert.equal(inactiveResult.users[0].isActive, false);
});

test("SYSTEM_ADMIN can paginate user results", async () => {
  const response = await requestAdmin(
    "/admin/users?role=PASSENGER&status=ALL&page=1&pageSize=1",
    { cookie: adminCookie },
  );

  assert.equal(response.status, 200);

  const result = await response.json() as {
    users: { id: string }[];
    pagination: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };

  assert.equal(result.users.length, 1);
  assert.equal(result.pagination.page, 1);
  assert.equal(result.pagination.pageSize, 1);
  assert.ok(result.pagination.total >= 1);
  assert.equal(
    result.pagination.totalPages,
    result.pagination.total,
  );
});

test("Invalid user search and filter parameters are rejected", async () => {
  const invalidQueries = [
    `?search=${"a".repeat(121)}`,
    "?role=INVALID",
    "?status=INVALID",
    "?page=0",
    "?pageSize=101",
  ];

  for (const query of invalidQueries) {
    const response = await requestAdmin(
      `/admin/users${query}`,
      { cookie: adminCookie },
    );

    assert.equal(response.status, 400, query);
  }
});

test("Unauthenticated users cannot view admin user details", async () => {
  const response = await requestAdmin(`/admin/users/${roleTargetId}`);

  assert.equal(response.status, 401);
});

test("STAFF cannot view admin user details", async () => {
  const response = await requestAdmin(`/admin/users/${roleTargetId}`, {
    cookie: staffCookie,
  });

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can view user details without exposing password hashes", async () => {
  const response = await requestAdmin(`/admin/users/${roleTargetId}`, {
    cookie: adminCookie,
  });

  assert.equal(response.status, 200);

  const result = await response.json() as {
    user: Record<string, unknown>;
  };

  assert.equal(result.user.id, roleTargetId);
  assert.equal(typeof result.user.email, "string");
  assert.equal("displayName" in result.user, true);
  assert.equal("personnel" in result.user, true);
  assert.equal("passwordHash" in result.user, false);
});

test("Invalid user IDs are rejected for user details", async () => {
  const response = await requestAdmin("/admin/users/not-a-uuid", {
    cookie: adminCookie,
  });

  assert.equal(response.status, 400);
});

test("Unknown user IDs return 404 for user details", async () => {
  const response = await requestAdmin(
    `/admin/users/${randomUUID()}`,
    { cookie: adminCookie },
  );

  assert.equal(response.status, 404);
});

test("SYSTEM_ADMIN can list unlinked personnel options", async () => {
  const response = await requestAdmin(
    "/admin/users/personnel-options",
    {
      cookie: adminCookie,
    },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    personnel: { id: string }[];
  };

  assert.ok(
    result.personnel.some(
      (personnel) => personnel.id === creationPersonnelId,
    ),
  );
});

test("PASSENGER cannot access personnel options", async () => {
  const response = await requestAdmin(
    "/admin/users/personnel-options",
    {
      cookie: passengerCookie,
    },
  );

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Account creation
// --------------------------------------------------

test("SYSTEM_ADMIN creation requests reject untrusted origins", async () => {
  const response = await requestAdmin("/admin/users", {
    method: "POST",
    cookie: adminCookie,
    body: {
      email: newAccountEmail,
      password: "TestPassword#2026!",
      personnelId: creationPersonnelId,
    },
  });

  assert.equal(response.status, 403);
});

test("STAFF cannot create user accounts", async () => {
  const response = await requestAdmin("/admin/users", {
    method: "POST",
    cookie: staffCookie,
    origin: trustedOrigin,
    body: {
      email: newAccountEmail,
      password: "TestPassword#2026!",
      personnelId: creationPersonnelId,
    },
  });

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can create a STAFF account with a linked personnel record", async () => {
  const response = await requestAdmin("/admin/users", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      email: newAccountEmail,
      password: "TestPassword#2026!",
      personnelId: creationPersonnelId,
    },
  });

  assert.equal(response.status, 201);

  const result = (await response.json()) as {
    user: {
      id: string;
      email: string;
      role: string;
      personnelId: string;
    };
  };

  createdAccountId = result.user.id;

  assert.equal(result.user.email, newAccountEmail);
  assert.equal(result.user.role, "STAFF");
  assert.equal(result.user.personnelId, creationPersonnelId);

  const storedUser = await prisma.user.findUnique({
    where: { id: createdAccountId },
    select: {
      passwordHash: true,
    },
  });

  assert.ok(storedUser);
  assert.ok(storedUser.passwordHash.startsWith("$argon2id$"));
  assert.notEqual(storedUser.passwordHash, "TestPassword#2026!");
  const auditEntry = await prisma.auditLog.findFirst({
    where: {
      action: "USER_CREATED",
      targetUserId: createdAccountId,
    },
  });

  assert.ok(auditEntry);
  assert.equal(auditEntry.actorUserId, adminId);
  assert.equal(auditEntry.targetUserId, createdAccountId);
  assert.equal(auditEntry.actorEmail, adminEmail);
  assert.equal(auditEntry.targetUserEmail, newAccountEmail);
  assert.equal(auditEntry.targetType, "USER");
  assert.equal(auditEntry.targetId, createdAccountId);

  assert.deepEqual(auditEntry.metadata, {
    role: "STAFF",
    personnelId: creationPersonnelId,
  });
});

test("A personnel record cannot be linked to a second account", async () => {
  const response = await requestAdmin("/admin/users", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      email: `duplicate-${randomUUID()}@example.test`,
      password: "AnotherTestPassword#2026!",
      personnelId: creationPersonnelId,
    },
  });

  assert.equal(response.status, 409);
});

// --------------------------------------------------
// Role management
// --------------------------------------------------

test("SYSTEM_ADMIN can promote a PASSENGER account to STAFF", async () => {
  const response = await requestAdmin(
    `/admin/users/${roleTargetId}/role`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        role: "STAFF",
        personnelId: rolePersonnelId,
      },
    },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    user: {
      role: string;
      personnelId: string;
    };
  };

  assert.equal(result.user.role, "STAFF");
  assert.equal(result.user.personnelId, rolePersonnelId);
const auditEntry = await prisma.auditLog.findFirst({
  where: {
    action: "USER_ROLE_CHANGED",
    targetUserId: roleTargetId,
  },
  orderBy: {
    createdAt: "desc",
  },
});

assert.ok(auditEntry);

assert.equal(auditEntry.actorUserId, adminId);
assert.ok(auditEntry.actorSessionId);
assert.equal(auditEntry.targetUserId, roleTargetId);
assert.equal(auditEntry.action, "USER_ROLE_CHANGED");
assert.equal(auditEntry.targetType, "USER");
assert.equal(auditEntry.targetId, roleTargetId);

assert.deepEqual(auditEntry.metadata, {
  previousRole: "PASSENGER",
  nextRole: "STAFF",
  previousPersonnelId: null,
  nextPersonnelId: rolePersonnelId,
  revokedSessionCount: 1,
});
});

test("Changing a user's role revokes their existing session", async () => {
  const response = await requestAdmin("/auth/me", {
    cookie: roleTargetCookie,
  });

  assert.equal(response.status, 401);
});

test("SYSTEM_ADMIN cannot remove their own administrator role", async () => {
  const response = await requestAdmin(
    `/admin/users/${adminId}/role`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        role: "STAFF",
        personnelId: rolePersonnelId,
      },
    },
  );

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Account status management
// --------------------------------------------------

test("SYSTEM_ADMIN can deactivate a user account and revoke its sessions", async () => {
  assert.ok(createdAccountId);

  const session = await createSession(createdAccountId);
  const targetCookie = `${SESSION_COOKIE_NAME}=${session.token}`;

  const response = await requestAdmin(
    `/admin/users/${createdAccountId}/status`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        isActive: false,
      },
    },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    user: {
      isActive: boolean;
    };
  };

  assert.equal(result.user.isActive, false);

  const meResponse = await requestAdmin("/auth/me", {
    cookie: targetCookie,
  });

  assert.equal(meResponse.status, 401);

const auditEntry = await prisma.auditLog.findFirst({
  where: {
    action: "USER_DEACTIVATED",
    targetUserId: createdAccountId,
  },
  orderBy: {
    createdAt: "desc",
  },
});

assert.ok(auditEntry);
assert.equal(auditEntry.actorUserId, adminId);
assert.equal(auditEntry.actorEmail, adminEmail);
assert.ok(auditEntry.actorSessionId);
assert.equal(auditEntry.targetUserEmail, newAccountEmail);

assert.deepEqual(auditEntry.metadata, {
  previousIsActive: true,
  nextIsActive: false,
  revokedSessionCount: 1,
});
});

test("SYSTEM_ADMIN cannot deactivate their own account", async () => {
  const response = await requestAdmin(
    `/admin/users/${adminId}/status`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        isActive: false,
      },
    },
  );

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can activate an inactive account and create an audit record", async () => {
  const response = await requestAdmin(
    `/admin/users/${inactiveUserId}/status`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        isActive: true,
      },
    },
  );

  assert.equal(response.status, 200);

  const result = await response.json() as {
    user: {
      isActive: boolean;
    };
  };

  assert.equal(result.user.isActive, true);

  const auditEntry = await prisma.auditLog.findFirst({
    where: {
      action: "USER_ACTIVATED",
      targetUserId: inactiveUserId,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  assert.ok(auditEntry);
  assert.equal(auditEntry.actorUserId, adminId);
  assert.ok(auditEntry.actorSessionId);
  assert.equal(auditEntry.targetUserEmail, inactiveEmail);

  assert.deepEqual(auditEntry.metadata, {
    previousIsActive: false,
    nextIsActive: true,
    revokedSessionCount: 0,
  });
});

test("Invalid account status values are rejected", async () => {
  const response = await requestAdmin(
    `/admin/users/${roleTargetId}/status`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        isActive: "false",
      },
    },
  );

  assert.equal(response.status, 400);
});

// --------------------------------------------------
// New role management and SYSTEM_ADMIN protection
// --------------------------------------------------

test("SYSTEM_ADMIN can assign OPERATIONS_ADMIN to a user", async () => {
  const target = await createTestUser("PASSENGER");

  const response = await requestAdmin(
    `/admin/users/${target.id}/role`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        role: "OPERATIONS_ADMIN",
      },
    },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    user: {
      role: string;
      personnelId: string | null;
    };
  };

  assert.equal(result.user.role, "OPERATIONS_ADMIN");
  assert.equal(result.user.personnelId, null);

  // Role changes must revoke existing sessions.
  const meResponse = await requestAdmin("/auth/me", {
    cookie: target.cookie,
  });

  assert.equal(meResponse.status, 401);
});

test("User management cannot assign SYSTEM_ADMIN role", async () => {
  const target = await createTestUser("PASSENGER");

  const response = await requestAdmin(
    `/admin/users/${target.id}/role`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        role: "SYSTEM_ADMIN",
      },
    },
  );

  assert.equal(response.status, 400);

  const result = (await response.json()) as {
    error: {
      code: string;
    };
  };

  assert.equal(result.error.code, "INVALID_ROLE");

  const storedUser = await prisma.user.findUnique({
    where: {
      id: target.id,
    },
    select: {
      role: true,
    },
  });

  assert.equal(storedUser?.role, "PASSENGER");
});

test("SYSTEM_ADMIN cannot demote another SYSTEM_ADMIN", async () => {
  const secondAdmin = await createTestUser("SYSTEM_ADMIN");

  const response = await requestAdmin(
    `/admin/users/${secondAdmin.id}/role`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        role: "PASSENGER",
      },
    },
  );

  assert.equal(response.status, 403);

  const result = (await response.json()) as {
    error: {
      code: string;
    };
  };

  assert.equal(
    result.error.code,
    "SYSTEM_ADMIN_ROLE_PROTECTED",
  );

  const storedUser = await prisma.user.findUnique({
    where: {
      id: secondAdmin.id,
    },
    select: {
      role: true,
      isActive: true,
    },
  });

  assert.equal(storedUser?.role, "SYSTEM_ADMIN");
  assert.equal(storedUser?.isActive, true);
});

test("SYSTEM_ADMIN cannot deactivate another SYSTEM_ADMIN", async () => {
  const secondAdmin = await createTestUser("SYSTEM_ADMIN");

  const response = await requestAdmin(
    `/admin/users/${secondAdmin.id}/status`,
    {
      method: "PATCH",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        isActive: false,
      },
    },
  );

  assert.equal(response.status, 403);

  const result = (await response.json()) as {
    error: {
      code: string;
    };
  };

  assert.equal(
    result.error.code,
    "SYSTEM_ADMIN_STATUS_PROTECTED",
  );

  const storedUser = await prisma.user.findUnique({
    where: {
      id: secondAdmin.id,
    },
    select: {
      role: true,
      isActive: true,
    },
  });

  assert.equal(storedUser?.role, "SYSTEM_ADMIN");
  assert.equal(storedUser?.isActive, true);
});