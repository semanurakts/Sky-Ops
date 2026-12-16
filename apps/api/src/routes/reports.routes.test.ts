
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

const createdUserIds: string[] = [];

let baseUrl: string;
let server: ReturnType<typeof app.listen> | undefined;

let adminCookie = "";
let staffCookie = "";
let passengerCookie = "";

async function createTestUser(
  role: "SYSTEM_ADMIN" | "STAFF" | "PASSENGER",
): Promise<string> {
  const user = await prisma.user.create({
    data: {
      email: `reports-${role.toLowerCase()}-${randomUUID()}@example.test`,
      passwordHash: "reports-test-unused",
      role,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  return `${SESSION_COOKIE_NAME}=${session.token}`;
}

async function requestReports(
  cookie?: string,
): Promise<Response> {
  return fetch(`${baseUrl}/reports/summary`, {
    headers: cookie
      ? {
          Cookie: cookie,
        }
      : {},
  });
}

before(async () => {
  adminCookie = await createTestUser("SYSTEM_ADMIN");
  staffCookie = await createTestUser("STAFF");
  passengerCookie = await createTestUser("PASSENGER");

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
        id: {
          in: createdUserIds,
        },
      },
    });
  }

  await prisma.$disconnect();
});

test("Unauthenticated users cannot access reports", async () => {
  const response = await requestReports();

  assert.equal(response.status, 401);
});

test("STAFF cannot access reports", async () => {
  const response = await requestReports(staffCookie);

  assert.equal(response.status, 403);
});

test("PASSENGER cannot access reports", async () => {
  const response = await requestReports(passengerCookie);

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can access operational report summary", async () => {
  const response = await requestReports(adminCookie);

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    generatedAt: string;
flightPerformance: {
  arrived: number;
  ongoing: number;
  delayed: number;
  cancelled: number;
  total: number;
};
    personnelFatigue: {
      rested: number;
      warning: number;
      critical: number;
      total: number;
    };
    topRoutes: {
      route: string;
      count: number;
    }[];
  };

  assert.ok(!Number.isNaN(Date.parse(result.generatedAt)));

const flightCounts = [
  result.flightPerformance.arrived,
  result.flightPerformance.ongoing,
  result.flightPerformance.delayed,
  result.flightPerformance.cancelled,
  result.flightPerformance.total,
];

  for (const count of flightCounts) {
    assert.ok(Number.isInteger(count));
    assert.ok(count >= 0);
  }

assert.equal(
  result.flightPerformance.arrived +
    result.flightPerformance.ongoing +
    result.flightPerformance.delayed +
    result.flightPerformance.cancelled,
  result.flightPerformance.total,
);

  const fatigueCounts = [
    result.personnelFatigue.rested,
    result.personnelFatigue.warning,
    result.personnelFatigue.critical,
    result.personnelFatigue.total,
  ];

  for (const count of fatigueCounts) {
    assert.ok(Number.isInteger(count));
    assert.ok(count >= 0);
  }

  assert.equal(
    result.personnelFatigue.rested +
      result.personnelFatigue.warning +
      result.personnelFatigue.critical,
    result.personnelFatigue.total,
  );

  assert.ok(Array.isArray(result.topRoutes));
  assert.ok(result.topRoutes.length <= 5);

  for (const route of result.topRoutes) {
    assert.ok(route.route.length > 0);
    assert.ok(Number.isInteger(route.count));
    assert.ok(route.count > 0);
  }
});
