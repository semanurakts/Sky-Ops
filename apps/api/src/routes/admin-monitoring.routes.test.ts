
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

interface TestAccount {
  id: string;
  cookie: string;
  token: string;
}

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let admin: TestAccount;
let staff: TestAccount;

const createdUserIds: string[] = [];

async function createTestAccount(
  role: TestRole,
): Promise<TestAccount> {
  const email = `${role.toLowerCase()}-monitoring-${randomUUID()}@example.test`;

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

interface MonitoringResponse {
  status: "healthy" | "degraded";
  checkedAt: string;
  api: {
    status: string;
    service: string;
    startedAt: string;
    uptimeSeconds: number;
    totalRequests: number;
    totalServerErrors: number;
    averageResponseTimeMs: number;
    lastResponseTimeMs: number | null;
    lastRequestAt: string | null;
  };
  database: {
    status: "connected" | "disconnected";
    responseTimeMs: number | null;
  };
  recentErrors: Array<{
    code: string;
    statusCode: number;
    timestamp: string;
  }>;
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

test("Unauthenticated users cannot access API monitoring", async () => {
  const response = await requestAdmin("/admin/monitoring/api");

  assert.equal(response.status, 401);
});

test("STAFF users cannot access API monitoring", async () => {
  const response = await requestAdmin("/admin/monitoring/api", {
    cookie: staff.cookie,
  });

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Monitoring response
// --------------------------------------------------

test("SYSTEM_ADMIN can view API and database monitoring metrics", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/api",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as MonitoringResponse;

  assert.equal(data.status, "healthy");
  assert.ok(
    !Number.isNaN(Date.parse(data.checkedAt)),
  );

  assert.equal(data.api.status, "healthy");
  assert.equal(data.api.service, "skyops-api");

  assert.ok(
    !Number.isNaN(Date.parse(data.api.startedAt)),
  );

  assert.ok(data.api.uptimeSeconds >= 0);
  assert.ok(data.api.totalRequests >= 2);
  assert.ok(data.api.totalServerErrors >= 0);
  assert.ok(data.api.averageResponseTimeMs >= 0);

  assert.ok(
    data.api.lastResponseTimeMs === null ||
      data.api.lastResponseTimeMs >= 0,
  );

  assert.equal(data.database.status, "connected");
  assert.ok(
    data.database.responseTimeMs !== null &&
      data.database.responseTimeMs >= 0,
  );

  assert.ok(Array.isArray(data.recentErrors));

  const serialized = JSON.stringify(data);

  assert.equal(serialized.includes(admin.token), false);
  assert.equal(serialized.includes(staff.token), false);
  assert.equal(serialized.includes("passwordHash"), false);
  assert.equal(serialized.includes("tokenHash"), false);
  assert.equal(serialized.includes("DATABASE_URL"), false);
  assert.equal(serialized.includes("connectionString"), false);
});

// --------------------------------------------------
// Request metrics
// --------------------------------------------------

test("API monitoring metrics update after completed requests", async () => {
  const healthResponse = await requestAdmin("/health");

  assert.equal(healthResponse.status, 200);

  const response = await requestAdmin(
    "/admin/monitoring/api",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as MonitoringResponse;

  assert.ok(data.api.totalRequests >= 1);
  assert.ok(data.api.lastRequestAt);

  assert.ok(
    !Number.isNaN(Date.parse(data.api.lastRequestAt)),
  );

  assert.ok(
    data.api.lastResponseTimeMs !== null &&
      data.api.lastResponseTimeMs >= 0,
  );
});

// --------------------------------------------------
// Read-only behavior
// --------------------------------------------------

test("API monitoring endpoint does not support POST requests", async () => {
  const response = await requestAdmin(
    "/admin/monitoring/api",
    {
      method: "POST",
      cookie: admin.cookie,
    },
  );

  assert.equal(response.status, 404);
});
