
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

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let adminCookie = "";
let staffCookie = "";
let passengerCookie = "";
let genderId = "";
let protectedPersonnelId = "";
let createdPersonnelId = "";

const createdUserIds: string[] = [];
const createdPersonnelIds: string[] = [];

async function createTestUser(
  role: "SYSTEM_ADMIN" | "STAFF" | "PASSENGER",
  personnelId?: string,
): Promise<{ id: string; cookie: string }> {
  const user = await prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-personnel-${randomUUID()}@example.test`,
      passwordHash: "integration-test-unused",
      role,
      ...(personnelId ? { personnelId } : {}),
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  return {
    id: user.id,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
  };
}

async function createTestPersonnel(): Promise<string> {
  const id = `TST${randomUUID().replace(/-/g, "").slice(0, 12)}`;

  await prisma.personnel.create({
    data: {
      id,
      name: "SkyOps Personnel Integration Test",
      role: "Pilot",
      genderId,
    },
  });

  createdPersonnelIds.push(id);
  return id;
}

async function request(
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
  const gender = await prisma.gender.findFirst({
    select: { id: true },
  });

  if (!gender) {
    throw new Error("Personnel integration tests require a Gender record.");
  }

  genderId = gender.id;

  const admin = await createTestUser("SYSTEM_ADMIN");
  adminCookie = admin.cookie;

  const staff = await createTestUser("STAFF");
  staffCookie = staff.cookie;

  const passenger = await createTestUser("PASSENGER");
  passengerCookie = passenger.cookie;

  // This personnel record is linked to a user and must not be deletable.
  protectedPersonnelId = await createTestPersonnel();
  await createTestUser("STAFF", protectedPersonnelId);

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

  // Delete only users and personnel created by this test.
  await prisma.user.deleteMany({
    where: { id: { in: createdUserIds } },
  });

  if (createdPersonnelIds.length > 0) {
    await prisma.personnel.deleteMany({
      where: { id: { in: createdPersonnelIds } },
    });
  }

  await prisma.$disconnect();
});

// --------------------------------------------------
// Access control
// --------------------------------------------------

test("Unauthenticated users cannot list personnel", async () => {
  const response = await request("/personnel");
  assert.equal(response.status, 401);
});

test("STAFF cannot list personnel", async () => {
  const response = await request("/personnel", {
    cookie: staffCookie,
  });

  assert.equal(response.status, 403);
});

test("PASSENGER cannot list personnel", async () => {
  const response = await request("/personnel", {
    cookie: passengerCookie,
  });

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can list personnel", async () => {
  const response = await request("/personnel", {
    cookie: adminCookie,
  });

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    personnel: { id: string }[];
  };

  assert.ok(Array.isArray(result.personnel));
  assert.ok(
    result.personnel.some(
      (person) => person.id === protectedPersonnelId,
    ),
  );
});

// --------------------------------------------------
// Personnel creation
// --------------------------------------------------

test("SYSTEM_ADMIN creation rejects untrusted origins", async () => {
  const response = await request("/personnel", {
    method: "POST",
    cookie: adminCookie,
    body: {
      name: "Untrusted Test",
      role: "Pilot",
      genderId,
    },
  });

  assert.equal(response.status, 403);
});

test("STAFF cannot create personnel", async () => {
  const response = await request("/personnel", {
    method: "POST",
    cookie: staffCookie,
    origin: trustedOrigin,
    body: {
      name: "Staff Test",
      role: "Pilot",
      genderId,
    },
  });

  assert.equal(response.status, 403);
});

test("Invalid personnel role is rejected", async () => {
  const response = await request("/personnel", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      name: "Invalid Role Test",
      role: "Manager",
      genderId,
    },
  });

  assert.equal(response.status, 400);
});

test("Invalid gender is rejected", async () => {
  const response = await request("/personnel", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      name: "Invalid Gender Test",
      role: "Pilot",
      genderId: "INVALID-GENDER",
    },
  });

  assert.equal(response.status, 400);
});

test("SYSTEM_ADMIN can create personnel", async () => {
  const response = await request("/personnel", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      name: "API Test Personnel",
      role: "Pilot",
      genderId,
    },
  });

  assert.equal(response.status, 201);

  const result = (await response.json()) as {
    personnel: {
      id: string;
      name: string;
      role: string;
      status: string;
      risk: string | null;
    };
  };

  createdPersonnelId = result.personnel.id;
  createdPersonnelIds.push(createdPersonnelId);

  assert.ok(createdPersonnelId);
  assert.equal(result.personnel.name, "API Test Personnel");
  assert.equal(result.personnel.role, "Pilot");
  assert.equal(result.personnel.status, "Müsait");
  assert.equal(result.personnel.risk, "Düşük");
});

// --------------------------------------------------
// Personnel details and history
// --------------------------------------------------

test("SYSTEM_ADMIN can get personnel details", async () => {
  assert.ok(createdPersonnelId);

  const response = await request(`/personnel/${createdPersonnelId}`, {
    cookie: adminCookie,
  });

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    personnel: { id: string; name: string };
  };

  assert.equal(result.personnel.id, createdPersonnelId);
  assert.equal(result.personnel.name, "API Test Personnel");
});

test("Personnel history returns an empty list when there are no flights", async () => {
  const response = await request(
    `/personnel/${createdPersonnelId}/history`,
    { cookie: adminCookie },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    flights: unknown[];
  };

  assert.deepEqual(result.flights, []);
});

test("Invalid personnel ID is rejected", async () => {
  const response = await request(
    "/personnel/123456789012345678901",
    { cookie: adminCookie },
  );

  assert.equal(response.status, 400);
});

test("Unknown personnel ID returns 404", async () => {
  const response = await request(
    "/personnel/UNKNOWN-TEST-ID",
    { cookie: adminCookie },
  );

  assert.equal(response.status, 404);
});

// --------------------------------------------------
// Personnel updates
// --------------------------------------------------

test("Personnel updates reject untrusted origins", async () => {
  const response = await request(`/personnel/${createdPersonnelId}`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { name: "Untrusted Update" },
  });

  assert.equal(response.status, 403);
});

test("Empty personnel update is rejected", async () => {
  const response = await request(`/personnel/${createdPersonnelId}`, {
    method: "PATCH",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {},
  });

  assert.equal(response.status, 400);
});

test("Invalid personnel name is rejected", async () => {
  const response = await request(`/personnel/${createdPersonnelId}`, {
    method: "PATCH",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: { name: "A" },
  });

  assert.equal(response.status, 400);
});

test("SYSTEM_ADMIN can update personnel details", async () => {
  const response = await request(`/personnel/${createdPersonnelId}`, {
    method: "PATCH",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      name: "API Test Personnel Updated",
      role: "Kabin Memuru",
    },
  });

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    personnel: { name: string; role: string };
  };

  assert.equal(result.personnel.name, "API Test Personnel Updated");
  assert.equal(result.personnel.role, "Kabin Memuru");
});

// --------------------------------------------------
// Safe deletion
// --------------------------------------------------

test("Personnel linked to a user account cannot be deleted", async () => {
  const response = await request(
    `/personnel/${protectedPersonnelId}`,
    {
      method: "DELETE",
      cookie: adminCookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 409);

  const exists = await prisma.personnel.findUnique({
    where: { id: protectedPersonnelId },
    select: { id: true },
  });

  assert.ok(exists);
});

test("SYSTEM_ADMIN can delete an unused personnel record", async () => {
  assert.ok(createdPersonnelId);

  const response = await request(
    `/personnel/${createdPersonnelId}`,
    {
      method: "DELETE",
      cookie: adminCookie,
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 204);
});

test("Deleted personnel cannot be retrieved", async () => {
  const response = await request(`/personnel/${createdPersonnelId}`, {
    cookie: adminCookie,
  });

  assert.equal(response.status, 404);
});
