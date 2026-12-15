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

let testRegistration = "";
let createdAircraftId = "";
let createdFlightId = "";
let testCountryId = "";
let testCityId = "";
let testAirportId = "";

const createdUserIds: string[] = [];

async function createTestUser(
  role: "SYSTEM_ADMIN" | "STAFF" | "PASSENGER",
): Promise<{ id: string; cookie: string }> {
  const user = await prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-aircraft-${randomUUID()}@example.test`,
      passwordHash: "integration-test-unused",
      role,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  return {
    id: user.id,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
  };
}

async function requestAircraft(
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
  adminCookie = admin.cookie;

  const staff = await createTestUser("STAFF");
  staffCookie = staff.cookie;

  const passenger = await createTestUser("PASSENGER");
  passengerCookie = passenger.cookie;

  testRegistration = `TST${randomUUID()
    .replace(/-/g, "")
    .slice(0, 12)
    .toUpperCase()}`;

  const tag = randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase();

  testCountryId = `AC${tag}`;
  testCityId = `AC-CITY-${tag}`;
  testAirportId = `AC-AIR-${tag}`;

  await prisma.country.create({
    data: {
      id: testCountryId,
      name: "Aircraft Test Country",
    },
  });

  await prisma.city.create({
    data: {
      id: testCityId,
      name: "Aircraft Test City",
      countryId: testCountryId,
    },
  });

  await prisma.airport.create({
    data: {
      id: testAirportId,
      code: `AT${tag}`,
      name: "Aircraft Test Airport",
      cityId: testCityId,
    },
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

  // Delete the temporary test flight first.
  if (createdFlightId) {
    await prisma.flight.deleteMany({
      where: {
        id: createdFlightId,
      },
    });
  }

  // Delete the temporary aircraft.
  if (createdAircraftId) {
    await prisma.aircraft.deleteMany({
      where: {
        id: createdAircraftId,
      },
    });
  }

  // Delete temporary airport, city and country.
  if (testAirportId) {
    await prisma.airport.deleteMany({
      where: {
        id: testAirportId,
      },
    });
  }

  if (testCityId) {
    await prisma.city.deleteMany({
      where: {
        id: testCityId,
      },
    });
  }

  if (testCountryId) {
    await prisma.country.deleteMany({
      where: {
        id: testCountryId,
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

test("Unauthenticated users cannot list aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft");

  assert.equal(response.status, 401);
});

test("STAFF cannot list aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    cookie: staffCookie,
  });

  assert.equal(response.status, 403);
});

test("PASSENGER cannot list aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    cookie: passengerCookie,
  });

  assert.equal(response.status, 403);
});

test("STAFF cannot create aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    method: "POST",
    cookie: staffCookie,
    origin: trustedOrigin,
    body: {
      registration: testRegistration,
      manufacturer: "Test Manufacturer",
      model: "Test Model",
    },
  });

  assert.equal(response.status, 403);
});

test("PASSENGER cannot create aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    method: "POST",
    cookie: passengerCookie,
    origin: trustedOrigin,
    body: {
      registration: testRegistration,
      manufacturer: "Test Manufacturer",
      model: "Test Model",
    },
  });

  assert.equal(response.status, 403);
});

// --------------------------------------------------
// Request validation
// --------------------------------------------------

test("Aircraft creation requires a trusted origin", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    method: "POST",
    cookie: adminCookie,
    body: {
      registration: testRegistration,
      manufacturer: "Test Manufacturer",
      model: "Test Model",
    },
  });

  assert.equal(response.status, 403);

  const result = (await response.json()) as {
    error?: { code?: string };
  };

  assert.equal(result.error?.code, "UNTRUSTED_ORIGIN");
});

test("Aircraft creation rejects missing fields", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      registration: "",
      manufacturer: "",
      model: "",
    },
  });

  assert.equal(response.status, 400);

  const result = (await response.json()) as {
    error?: { code?: string };
  };

  assert.equal(result.error?.code, "MISSING_FIELDS");
});

// --------------------------------------------------
// Aircraft management
// --------------------------------------------------

test("SYSTEM_ADMIN can create an aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      registration: ` ${testRegistration.toLowerCase()} `,
      manufacturer: "Test Manufacturer",
      model: "Test Model",
      currentAirportId: testAirportId,
    },
  });

  assert.equal(response.status, 201);

  const result = (await response.json()) as {
    aircraft: {
      id: string;
      registration: string;
      manufacturer: string;
      model: string;
      isActive: boolean;
    };
  };

  assert.ok(result.aircraft.id);
  assert.equal(result.aircraft.registration, testRegistration);
  assert.equal(result.aircraft.manufacturer, "Test Manufacturer");
  assert.equal(result.aircraft.model, "Test Model");
  assert.equal(result.aircraft.isActive, true);

  createdAircraftId = result.aircraft.id;
});

test("SYSTEM_ADMIN can list aircraft", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    cookie: adminCookie,
  });

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    aircraft: Array<{
      id: string;
      registration: string;
    }>;
  };

  assert.ok(Array.isArray(result.aircraft));

  const createdAircraft = result.aircraft.find(
    (aircraft) => aircraft.id === createdAircraftId,
  );

  assert.ok(createdAircraft);
  assert.equal(createdAircraft.registration, testRegistration);
});

test("Duplicate aircraft registrations are rejected", async () => {
  const response = await requestAircraft("/admin/aircraft", {
    method: "POST",
    cookie: adminCookie,
    origin: trustedOrigin,
    body: {
      registration: testRegistration.toLowerCase(),
      manufacturer: "Another Manufacturer",
      model: "Another Model",
      currentAirportId: testAirportId,
    },
  });

  assert.equal(response.status, 409);

  const result = (await response.json()) as {
    error?: { code?: string };
  };

  assert.equal(
    result.error?.code,
    "AIRCRAFT_ALREADY_EXISTS",
  );
});


const validSeatPlan = {
  seats: [
    {
      seatNumber: "1A",
      rowNumber: 1,
      columnLetter: "A",
      cabinClass: "BUSINESS",
      isExitRow: false,
      isExtraLegroom: false,
    },
    {
      seatNumber: "1B",
      rowNumber: 1,
      columnLetter: "B",
      cabinClass: "BUSINESS",
      isExitRow: false,
      isExtraLegroom: false,
    },
    {
      seatNumber: "2A",
      rowNumber: 2,
      columnLetter: "A",
      cabinClass: "ECONOMY",
      isExitRow: false,
      isExtraLegroom: true,
    },
  ],
};

test("Unauthenticated users cannot view an aircraft seat plan", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
  );

  assert.equal(response.status, 401);
});

test("STAFF cannot update an aircraft seat plan", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: staffCookie,
      origin: trustedOrigin,
      body: validSeatPlan,
    },
  );

  assert.equal(response.status, 403);
});

test("PASSENGER cannot update an aircraft seat plan", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: passengerCookie,
      origin: trustedOrigin,
      body: validSeatPlan,
    },
  );

  assert.equal(response.status, 403);
});

test("Aircraft seat plan update requires a trusted origin", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: adminCookie,
      body: validSeatPlan,
    },
  );

  assert.equal(response.status, 403);
});

test("SYSTEM_ADMIN can create an aircraft seat plan", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: validSeatPlan,
    },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    aircraft: {
      id: string;
      seats: Array<{
        seatNumber: string;
        cabinClass: string;
      }>;
    };
  };

  assert.equal(result.aircraft.id, createdAircraftId);
  assert.equal(result.aircraft.seats.length, 3);
  assert.deepEqual(
    result.aircraft.seats.map((seat) => seat.seatNumber),
    ["1A", "1B", "2A"],
  );
});

test("SYSTEM_ADMIN can retrieve an aircraft seat plan", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      cookie: adminCookie,
    },
  );

  assert.equal(response.status, 200);

  const result = (await response.json()) as {
    aircraft: {
      registration: string;
      seats: Array<{
        seatNumber: string;
        cabinClass: string;
        isExtraLegroom: boolean;
      }>;
    };
  };

  assert.equal(result.aircraft.registration, testRegistration);
  assert.equal(result.aircraft.seats.length, 3);

  const extraLegroomSeat = result.aircraft.seats.find(
    (seat) => seat.seatNumber === "2A",
  );

  assert.equal(extraLegroomSeat?.isExtraLegroom, true);
});

test("Duplicate seats in a seat plan are rejected", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        seats: [
          {
            seatNumber: "1A",
            rowNumber: 1,
            columnLetter: "A",
            cabinClass: "ECONOMY",
          },
          {
            seatNumber: "1A",
            rowNumber: 1,
            columnLetter: "A",
            cabinClass: "ECONOMY",
          },
        ],
      },
    },
  );

  assert.equal(response.status, 400);

  const result = (await response.json()) as {
    error?: { code?: string };
  };

  assert.equal(result.error?.code, "DUPLICATE_SEAT");
});

test("Invalid cabin classes are rejected", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        seats: [
          {
            seatNumber: "1A",
            rowNumber: 1,
            columnLetter: "A",
            cabinClass: "PREMIUM",
          },
        ],
      },
    },
  );

  assert.equal(response.status, 400);

  const result = (await response.json()) as {
    error?: { code?: string };
  };

  assert.equal(result.error?.code, "INVALID_CABIN_CLASS");
});

test("Empty aircraft seat plans are rejected", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: {
        seats: [],
      },
    },
  );

  assert.equal(response.status, 400);
});

test("Invalid aircraft IDs are rejected", async () => {
  const response = await requestAircraft(
    "/admin/aircraft/invalid-id/seats",
    {
      cookie: adminCookie,
    },
  );

  assert.equal(response.status, 400);
});

test("Missing aircraft IDs return 404", async () => {
  const response = await requestAircraft(
    `/admin/aircraft/${randomUUID()}/seats`,
    {
      cookie: adminCookie,
    },
  );

  assert.equal(response.status, 404);
});

test("Aircraft seat plans cannot be changed after flight assignment", async () => {
  createdFlightId = `TST${randomUUID().replace(/-/g, "").slice(0, 12)}`;

  const departureDate = new Date();
  departureDate.setUTCDate(departureDate.getUTCDate() + 30);
  departureDate.setUTCHours(0, 0, 0, 0);

  await prisma.flight.create({
    data: {
      id: createdFlightId,
      flightNo: "9999",
      route: "TEST > TEST",
      departureDate,
      departureTime: "12:00",
    },
  });

  await prisma.flightAircraft.create({
    data: {
      flightId: createdFlightId,
      aircraftId: createdAircraftId,
    },
  });

  const response = await requestAircraft(
    `/admin/aircraft/${createdAircraftId}/seats`,
    {
      method: "PUT",
      cookie: adminCookie,
      origin: trustedOrigin,
      body: validSeatPlan,
    },
  );

  assert.equal(response.status, 409);

  const result = (await response.json()) as {
    error?: { code?: string };
  };

  assert.equal(
    result.error?.code,
    "AIRCRAFT_SEAT_PLAN_LOCKED",
  );
});
