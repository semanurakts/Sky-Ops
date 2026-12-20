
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

interface SystemLogFixture {
  id: string;
  requestId: string;
  level: "INFO" | "WARN" | "ERROR";
  createdAt: Date;
}

interface SystemLogsResponse {
  logs: Array<{
    id: string;
    level: "INFO" | "WARN" | "ERROR";
    source: string;
    message: string;
    requestId: string | null;
    method: string | null;
    path: string | null;
    statusCode: number | null;
    durationMs: number | null;
    metadata: unknown;
    createdAt: string;
  }>;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let admin: TestAccount;
let staff: TestAccount;

let seededLogs: SystemLogFixture[] = [];

const createdUserIds: string[] = [];
const createdRequestIds: string[] = [];

const fixtureSource = `SYSTEM_LOGS_TEST_${randomUUID()}`;
const messageSearchMarker = `MESSAGE_SEARCH_${randomUUID()}`;
const pathSearchMarker = `PATH_SEARCH_${randomUUID()}`;

async function createTestAccount(
  role: TestRole,
): Promise<TestAccount> {
  const email =
    `${role.toLowerCase()}-system-logs-${randomUUID()}@example.test`;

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

async function createSystemLog(
  level: "INFO" | "WARN" | "ERROR",
  createdAt: Date,
  options: {
    message?: string;
    path?: string;
    statusCode?: number;
  } = {},
): Promise<SystemLogFixture> {
  const requestId = `system-logs-test-${randomUUID()}`;

  createdRequestIds.push(requestId);

  const record = await prisma.systemLog.create({
    data: {
      level,
      source: fixtureSource,
      message: options.message ?? `${level} integration test event`,
      requestId,
      method: "GET",
      path: options.path ?? "/integration/system-logs",
      statusCode: options.statusCode ?? 200,
      durationMs: 12.5,
      metadata: {
        testRun: fixtureSource,
        fixture: true,
      },
      createdAt,
    },
    select: {
      id: true,
      requestId: true,
      level: true,
      createdAt: true,
    },
  });

return {
  ...record,
  requestId,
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

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
  });

  const requestId = response.headers.get("x-request-id");

  if (requestId) {
    createdRequestIds.push(requestId);
  }

  return response;
}

before(async () => {
  admin = await createTestAccount("SYSTEM_ADMIN");
  staff = await createTestAccount("STAFF");

  const now = Date.now();

  seededLogs = [
    await createSystemLog(
      "INFO",
      new Date(now - 180_000),
      {
        message: `Information event ${messageSearchMarker}`,
      },
    ),
    await createSystemLog(
      "WARN",
      new Date(now - 120_000),
      {
        path: `/integration/${pathSearchMarker}`,
        statusCode: 429,
      },
    ),
    await createSystemLog(
      "ERROR",
      new Date(now - 60_000),
      {
        message: "Database integration error",
        path: "/integration/database/error",
        statusCode: 500,
      },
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

  await prisma.systemLog.deleteMany({
    where: {
      OR: [
        { requestId: { in: createdRequestIds } },
        { source: fixtureSource },
      ],
    },
  });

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

test("Unauthenticated users cannot list system logs", async () => {
  const response = await requestAdmin("/admin/system-logs");

  assert.equal(response.status, 401);
});

test("STAFF users cannot list system logs", async () => {
  const response = await requestAdmin(
    "/admin/system-logs",
    { cookie: staff.cookie },
  );

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Listing and pagination
// --------------------------------------------------

test("SYSTEM_ADMIN can list system logs in descending order", async () => {
  const response = await requestAdmin(
    `/admin/system-logs?source=${fixtureSource}&page=1&pageSize=2`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as SystemLogsResponse;

  assert.equal(data.logs.length, 2);
  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.pageSize, 2);
  assert.equal(data.pagination.total, 3);
  assert.equal(data.pagination.totalPages, 2);

  assert.deepEqual(
    data.logs.map((log) => log.id),
    [seededLogs[2].id, seededLogs[1].id],
  );

  const serialized = JSON.stringify(data);

  assert.equal(serialized.includes(admin.token), false);
  assert.equal(serialized.includes(staff.token), false);
  assert.equal(serialized.includes("passwordHash"), false);
  assert.equal(serialized.includes("tokenHash"), false);
});

test("System log pagination returns the second page", async () => {
  const response = await requestAdmin(
    `/admin/system-logs?source=${fixtureSource}&page=2&pageSize=2`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as SystemLogsResponse;

  assert.equal(data.logs.length, 1);
  assert.equal(data.logs[0].id, seededLogs[0].id);
  assert.equal(data.pagination.page, 2);
  assert.equal(data.pagination.totalPages, 2);
});

// --------------------------------------------------
// Filters
// --------------------------------------------------

test("System logs can be filtered by severity level", async () => {
  const response = await requestAdmin(
    `/admin/system-logs?source=${fixtureSource}&level=ERROR`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as SystemLogsResponse;

  assert.equal(data.pagination.total, 1);
  assert.equal(data.logs[0].level, "ERROR");
  assert.equal(data.logs[0].id, seededLogs[2].id);
});

test("System logs can be filtered by source", async () => {
  const response = await requestAdmin(
    `/admin/system-logs?source=${fixtureSource}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as SystemLogsResponse;

  assert.equal(data.pagination.total, 3);

  assert.ok(
    data.logs.every((log) => log.source === fixtureSource),
  );

  const emptyResponse = await requestAdmin(
    `/admin/system-logs?source=${encodeURIComponent(
      `NON_EXISTENT_${randomUUID()}`,
    )}`,
    { cookie: admin.cookie },
  );

  assert.equal(emptyResponse.status, 200);

  const emptyData =
    (await emptyResponse.json()) as SystemLogsResponse;

  assert.equal(emptyData.pagination.total, 0);
  assert.equal(emptyData.logs.length, 0);
});

test("System logs can be searched by message and endpoint path", async () => {
  const messageResponse = await requestAdmin(
    `/admin/system-logs?search=${encodeURIComponent(messageSearchMarker)}`,
    { cookie: admin.cookie },
  );

  assert.equal(messageResponse.status, 200);

  const messageData =
    (await messageResponse.json()) as SystemLogsResponse;

  assert.equal(messageData.pagination.total, 1);
  assert.equal(
    messageData.logs[0].id,
    seededLogs[0].id,
  );

  const pathResponse = await requestAdmin(
    `/admin/system-logs?search=${encodeURIComponent(pathSearchMarker)}`,
    { cookie: admin.cookie },
  );

  assert.equal(pathResponse.status, 200);

  const pathData =
    (await pathResponse.json()) as SystemLogsResponse;

  assert.equal(pathData.pagination.total, 1);
  assert.equal(
    pathData.logs[0].id,
    seededLogs[1].id,
  );
});

test("System logs can be filtered by HTTP status code", async () => {
  const response = await requestAdmin(
    `/admin/system-logs?source=${fixtureSource}&statusCode=500`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as SystemLogsResponse;

  assert.equal(data.pagination.total, 1);
  assert.equal(data.logs[0].statusCode, 500);
  assert.equal(data.logs[0].id, seededLogs[2].id);
});

// --------------------------------------------------
// Date filtering
// --------------------------------------------------

test("System logs support inclusive date range filtering", async () => {
  const record = seededLogs[1];
  const timestamp = encodeURIComponent(record.createdAt.toISOString());

  const response = await requestAdmin(
    `/admin/system-logs?source=${fixtureSource}&from=${timestamp}&to=${timestamp}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as SystemLogsResponse;

  assert.equal(data.pagination.total, 1);
  assert.equal(data.logs[0].id, record.id);
});

// --------------------------------------------------
// Validation
// --------------------------------------------------

test("Invalid system log filters and pagination are rejected", async () => {
  const invalidPaths = [
    "/admin/system-logs?level=DEBUG",
    "/admin/system-logs?source=",
    "/admin/system-logs?search=",
    "/admin/system-logs?search=" + "a".repeat(201),
    "/admin/system-logs?statusCode=99",
    "/admin/system-logs?statusCode=600",
    "/admin/system-logs?from=not-a-date",
    "/admin/system-logs?page=0",
    "/admin/system-logs?pageSize=101",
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

test("System log date range rejects a start date later than the end date", async () => {
  const from = encodeURIComponent(
    new Date(Date.now()).toISOString(),
  );

  const to = encodeURIComponent(
    new Date(Date.now() - 60_000).toISOString(),
  );

  const response = await requestAdmin(
    `/admin/system-logs?from=${from}&to=${to}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 400);
});

// --------------------------------------------------
// Read-only behavior
// --------------------------------------------------

test("System logs endpoint does not support POST requests", async () => {
  const response = await requestAdmin(
    "/admin/system-logs",
    {
      method: "POST",
      cookie: admin.cookie,
    },
  );

  assert.equal(response.status, 404);
});
