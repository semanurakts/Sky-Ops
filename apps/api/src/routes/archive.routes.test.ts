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

type TestRole = "SYSTEM_ADMIN" | "STAFF" | "PASSENGER";

interface ArchiveFlight {
  id: string;
  flightNo: string;
  route: string;
  departureDate: string;
  departureTime: string;
  status: string;
  pilot: {
    id: string;
    name: string;
  } | null;
}

interface ArchiveResponse {
  flights: ArchiveFlight[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
}

const createdUserIds: string[] = [];
const createdFlightIds: string[] = [];

const cookies: Partial<Record<TestRole, string>> = {};

const suffix = randomUUID().replace(/-/g, "").slice(0, 8);

const archiveSearch = `A${suffix.slice(0, 6)}`;
const paginationSearch = `P${suffix.slice(0, 6)}`;

let baseUrl = "";
let server: ReturnType<typeof app.listen> | undefined;

function dateInDays(days: number): Date {
  const date = new Date();

  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);

  return date;
}

async function createTestUser(role: TestRole): Promise<void> {
  const user = await prisma.user.create({
    data: {
      email: `archive-${role.toLowerCase()}-${randomUUID()}@example.test`,
      passwordHash: "archive-test-unused",
      role,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  cookies[role] = `${SESSION_COOKIE_NAME}=${session.token}`;
}

async function createArchiveFlight(input: {
  token: string;
  key: string;
  daysAgo: number;
  time?: string;
  status?: string;
}): Promise<void> {
  const id = `ar-${randomUUID().replace(/-/g, "").slice(0, 16)}`;

  await prisma.flight.create({
    data: {
      id,
      flightNo: `${input.token}-${input.key}`,
      route: `TEST-${input.token}-${input.key}`,
      departureDate: dateInDays(-input.daysAgo),
      departureTime: input.time ?? "12:00",
      status: input.status ?? "ARRIVED",
    },
  });

  createdFlightIds.push(id);
}

async function request(
  path: string,
  role?: TestRole,
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (role && cookies[role]) {
    headers.Cookie = cookies[role]!;
  }

  return fetch(`${baseUrl}${path}`, {
    headers,
  });
}

before(async () => {
  await createTestUser("SYSTEM_ADMIN");
  await createTestUser("STAFF");
  await createTestUser("PASSENGER");

  // Archive records: only three should appear in the result.
  await createArchiveFlight({
    token: archiveSearch,
    key: "older",
    daysAgo: 40,
    time: "12:00",
    status: "ARRIVED",
  });

  await createArchiveFlight({
    token: archiveSearch,
    key: "newer",
    daysAgo: 35,
    time: "14:00",
    status: "CANCELLED",
  });

  await createArchiveFlight({
    token: archiveSearch,
    key: "same-later",
    daysAgo: 35,
    time: "16:00",
    status: "ARRIVED",
  });

  // Old but not completed: must be excluded.
  await createArchiveFlight({
    token: archiveSearch,
    key: "active",
    daysAgo: 45,
    status: "SCHEDULED",
  });

  // Completed but not old enough: must be excluded.
  await createArchiveFlight({
    token: archiveSearch,
    key: "recent",
    daysAgo: 10,
    status: "ARRIVED",
  });

  // Exactly 30 days old: must be excluded.
  await createArchiveFlight({
    token: archiveSearch,
    key: "boundary",
    daysAgo: 30,
    status: "CANCELLED",
  });

  // Create 16 archive records to verify pagination.
  for (let index = 0; index < 16; index++) {
    await createArchiveFlight({
      token: paginationSearch,
      key: `p${String(index).padStart(2, "0")}`,
      daysAgo: 31 + index,
      status: index % 2 === 0 ? "ARRIVED" : "CANCELLED",
    });
  }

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

  if (createdFlightIds.length > 0) {
    await prisma.flight.deleteMany({
      where: {
        id: {
          in: createdFlightIds,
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

test("Unauthenticated users cannot access the archive", async () => {
  const response = await request("/archive");

  assert.equal(response.status, 401);
});

test("STAFF cannot access the archive", async () => {
  const response = await request("/archive", "STAFF");

  assert.equal(response.status, 403);
});

test("PASSENGER cannot access the archive", async () => {
  const response = await request("/archive", "PASSENGER");

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can access archived flights", async () => {
  const response = await request(
    `/archive?search=${encodeURIComponent(archiveSearch)}`,
    "SYSTEM_ADMIN",
  );

  assert.equal(response.status, 200);

  const result = await response.json() as ArchiveResponse;

  assert.equal(result.flights.length, 3);
  assert.equal(result.pagination.total, 3);
  assert.equal(result.pagination.pageSize, 15);
  assert.equal(result.pagination.totalPages, 1);

  assert.deepEqual(
    result.flights.map((flight) => flight.flightNo),
    [
      `${archiveSearch}-same-later`,
      `${archiveSearch}-newer`,
      `${archiveSearch}-older`,
    ],
  );

  assert.deepEqual(
    result.flights.map((flight) => flight.status),
    ["ARRIVED", "CANCELLED", "ARRIVED"],
  );

  assert.ok(
    result.flights.every((flight) => flight.pilot === null),
  );
});

test("Archive pagination returns 15 records on the first page and one on the second", async () => {
  const firstResponse = await request(
    `/archive?search=${encodeURIComponent(paginationSearch)}&page=1`,
    "SYSTEM_ADMIN",
  );

  assert.equal(firstResponse.status, 200);

  const firstPage = await firstResponse.json() as ArchiveResponse;

  assert.equal(firstPage.flights.length, 15);
  assert.equal(firstPage.pagination.total, 16);
  assert.equal(firstPage.pagination.totalPages, 2);
  assert.equal(firstPage.pagination.hasNext, true);
  assert.equal(firstPage.pagination.hasPrevious, false);

  const secondResponse = await request(
    `/archive?search=${encodeURIComponent(paginationSearch)}&page=2`,
    "SYSTEM_ADMIN",
  );

  assert.equal(secondResponse.status, 200);

  const secondPage = await secondResponse.json() as ArchiveResponse;

  assert.equal(secondPage.flights.length, 1);
  assert.equal(secondPage.pagination.page, 2);
  assert.equal(secondPage.pagination.hasNext, false);
  assert.equal(secondPage.pagination.hasPrevious, true);
});

test("Invalid archive page numbers are rejected", async () => {
  const response = await request("/archive?page=0", "SYSTEM_ADMIN");

  assert.equal(response.status, 400);
});

test("Archive rejects excessively long search text", async () => {
  const search = "A".repeat(101);

  const response = await request(
    `/archive?search=${search}`,
    "SYSTEM_ADMIN",
  );

  assert.equal(response.status, 400);
});