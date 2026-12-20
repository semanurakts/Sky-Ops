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
}

interface RequestOptions {
  method?: string;
  cookie?: string;
  origin?: string;
  body?: unknown;
}

interface ConfigurationItem {
  key: string;
  category: string;
  valueType: "INTEGER";
  value: number;
  description: string;
  min: number;
  max: number;
  updatedAt: string;
}

interface ConfigurationsResponse {
  configurations: ConfigurationItem[];
}

interface HistoryResponse {
  history: Array<{
    id: string;
    configurationKey: string;
    oldValue: number | null;
    newValue: number;
    actorUserId: string;
    actorEmail: string;
    actorSessionId: string | null;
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

const createdUserIds: string[] = [];
const createdRequestIds: string[] = [];

const trustedOrigin = "http://localhost:5173";

async function createTestAccount(
  role: TestRole,
): Promise<TestAccount> {
  const email =
    `${role.toLowerCase()}-system-config-${randomUUID()}@example.test`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "integration-test-unused",
      role,
      isActive: true,
    },
    select: {
      id: true,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  return {
    id: user.id,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
  };
}

async function request(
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

  let body: string | undefined;

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(body !== undefined ? { body } : {}),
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

  if (createdRequestIds.length > 0) {
    await prisma.systemLog.deleteMany({
      where: {
        requestId: {
          in: createdRequestIds,
        },
      },
    });
  }

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({
      where: {
        id: {
          in: createdUserIds,
        },
      },
    });
  }

  await prisma.$disconnect();
});

// --------------------------------------------------
// Access control
// --------------------------------------------------

test("Unauthenticated users cannot list system configuration", async () => {
  const response = await request("/admin/system-configuration");

  assert.equal(response.status, 401);
});

test("STAFF users cannot list system configuration", async () => {
  const response = await request(
    "/admin/system-configuration",
    { cookie: staff.cookie },
  );

  assert.equal(response.status, 403);
});

test("Unauthenticated users cannot read configuration history", async () => {
  const response = await request(
    "/admin/system-configuration/history",
  );

  assert.equal(response.status, 401);
});

test("STAFF users cannot read configuration history", async () => {
  const response = await request(
    "/admin/system-configuration/history",
    { cookie: staff.cookie },
  );

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Configuration listing
// --------------------------------------------------

test("SYSTEM_ADMIN can list exactly the approved configuration settings", async () => {
  const response = await request(
    "/admin/system-configuration",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as ConfigurationsResponse;

  assert.equal(data.configurations.length, 3);

  const settings = new Map(
    data.configurations.map((item) => [item.key, item]),
  );

  assert.equal(settings.get("session.timeout_minutes")?.value, 480);
  assert.equal(
    settings.get("booking.hold_duration_minutes")?.value,
    15,
  );
  assert.equal(settings.get("booking.max_passengers")?.value, 9);

  assert.equal(settings.get("session.timeout_minutes")?.min, 15);
  assert.equal(settings.get("session.timeout_minutes")?.max, 1440);

  assert.equal(
    settings.get("booking.hold_duration_minutes")?.min,
    5,
  );
  assert.equal(
    settings.get("booking.hold_duration_minutes")?.max,
    60,
  );

  assert.equal(settings.get("booking.max_passengers")?.min, 1);
  assert.equal(settings.get("booking.max_passengers")?.max, 9);
});

// --------------------------------------------------
// Configuration history listing
// --------------------------------------------------

test("SYSTEM_ADMIN can list configuration history", async () => {
  const response = await request(
    "/admin/system-configuration/history",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");

  const data = (await response.json()) as HistoryResponse;

  assert.ok(Array.isArray(data.history));
  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.pageSize, 20);
  assert.ok(data.pagination.total >= 0);
});

test("Configuration history can be filtered by an approved key", async () => {
  const key = "session.timeout_minutes";

  const response = await request(
    `/admin/system-configuration/history?key=${encodeURIComponent(key)}`,
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as HistoryResponse;

  assert.ok(
    data.history.every((entry) => entry.configurationKey === key),
  );
});

test("Configuration history supports pagination", async () => {
  const response = await request(
    "/admin/system-configuration/history?page=1&pageSize=5",
    { cookie: admin.cookie },
  );

  assert.equal(response.status, 200);

  const data = (await response.json()) as HistoryResponse;

  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.pageSize, 5);
  assert.ok(data.history.length <= 5);
});

test("Invalid configuration history filters and pagination are rejected", async () => {
  const invalidPaths = [
    "/admin/system-configuration/history?key=",
    "/admin/system-configuration/history?key=database.password",
    "/admin/system-configuration/history?page=0",
    "/admin/system-configuration/history?pageSize=101",
    "/admin/system-configuration/history?page=invalid",
  ];

  for (const path of invalidPaths) {
    const response = await request(path, {
      cookie: admin.cookie,
    });

    assert.equal(
      response.status,
      400,
      `Expected 400 for ${path}, received ${response.status}`,
    );
  }
});

// --------------------------------------------------
// Trusted Origin / CSRF protection
// --------------------------------------------------

test("Configuration updates reject requests without a trusted Origin", async () => {
  const response = await request(
    "/admin/system-configuration/session.timeout_minutes",
    {
      method: "PUT",
      cookie: admin.cookie,
      body: { value: 600 },
    },
  );

  assert.equal(response.status, 403);

  const data = await response.json() as {
    error: { code: string };
  };

  assert.equal(data.error.code, "UNTRUSTED_ORIGIN");
});

test("Configuration updates reject untrusted origins", async () => {
  const response = await request(
    "/admin/system-configuration/session.timeout_minutes",
    {
      method: "PUT",
      cookie: admin.cookie,
      origin: "https://untrusted.example",
      body: { value: 600 },
    },
  );

  assert.equal(response.status, 403);
});

test("Unauthenticated configuration updates are rejected", async () => {
  const response = await request(
    "/admin/system-configuration/session.timeout_minutes",
    {
      method: "PUT",
      origin: trustedOrigin,
      body: { value: 600 },
    },
  );

  assert.equal(response.status, 401);
});

test("STAFF users cannot update configuration even with a trusted origin", async () => {
  const response = await request(
    "/admin/system-configuration/session.timeout_minutes",
    {
      method: "PUT",
      cookie: staff.cookie,
      origin: trustedOrigin,
      body: { value: 600 },
    },
  );

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Configuration validation
// --------------------------------------------------

test("Configuration updates reject out-of-range and invalid values", async () => {
  const initialHistoryCount =
    await prisma.systemConfigurationHistory.count();

  const invalidInputs = [
    {
      key: "session.timeout_minutes",
      value: 14,
    },
    {
      key: "session.timeout_minutes",
      value: 1441,
    },
    {
      key: "booking.hold_duration_minutes",
      value: 4,
    },
    {
      key: "booking.hold_duration_minutes",
      value: 61,
    },
    {
      key: "booking.max_passengers",
      value: 0,
    },
    {
      key: "booking.max_passengers",
      value: 10,
    },
    {
      key: "booking.max_passengers",
      value: 2.5,
    },
    {
      key: "booking.max_passengers",
      value: "5",
    },
    {
      key: "booking.max_passengers",
      value: null,
    },
  ];

  for (const input of invalidInputs) {
    const response = await request(
      `/admin/system-configuration/${input.key}`,
      {
        method: "PUT",
        cookie: admin.cookie,
        origin: trustedOrigin,
        body: { value: input.value },
      },
    );

    assert.equal(
      response.status,
      400,
      `Expected 400 for ${input.key}=${String(input.value)}`,
    );
  }

  const finalHistoryCount =
    await prisma.systemConfigurationHistory.count();

  assert.equal(finalHistoryCount, initialHistoryCount);
});

test("Configuration update rejects a missing value", async () => {
  const response = await request(
    "/admin/system-configuration/session.timeout_minutes",
    {
      method: "PUT",
      cookie: admin.cookie,
      origin: trustedOrigin,
      body: {},
    },
  );

  assert.equal(response.status, 400);
});

test("Configuration update rejects unapproved keys", async () => {
  const response = await request(
    "/admin/system-configuration/database.password",
    {
      method: "PUT",
      cookie: admin.cookie,
      origin: trustedOrigin,
      body: { value: 123 },
    },
  );

  assert.equal(response.status, 404);
});

// --------------------------------------------------
// Read-only and method behavior
// --------------------------------------------------

test("Configuration listing does not support POST", async () => {
  const response = await request(
    "/admin/system-configuration",
    {
      method: "POST",
      cookie: admin.cookie,
    },
  );

  assert.equal(response.status, 404);
});

test("Configuration history does not support POST", async () => {
  const response = await request(
    "/admin/system-configuration/history",
    {
      method: "POST",
      cookie: admin.cookie,
    },
  );

  assert.equal(response.status, 404);
});

test("SYSTEM_ADMIN can submit the current value without creating history", async () => {
  const beforeCount =
    await prisma.systemConfigurationHistory.count();

  const response = await request(
    "/admin/system-configuration/session.timeout_minutes",
    {
      method: "PUT",
      cookie: admin.cookie,
      origin: trustedOrigin,
      body: { value: 480 },
    },
  );

  assert.equal(response.status, 200);

  const data = await response.json() as {
    configuration: {
      changed: boolean;
      oldValue: number;
      value: number;
    };
  };

  assert.equal(data.configuration.changed, false);
  assert.equal(data.configuration.oldValue, 480);
  assert.equal(data.configuration.value, 480);

  const afterCount =
    await prisma.systemConfigurationHistory.count();

  assert.equal(afterCount, beforeCount);
});