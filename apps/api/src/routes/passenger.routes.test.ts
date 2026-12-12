import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  createSession,
  SESSION_COOKIE_NAME,
} from "../services/session.service.js";

const createdUserIds: string[] = [];
const createdFlightIds: string[] = [];

type TestRole = "ADMIN" | "STAFF" | "PASSENGER";

const cookies: Partial<Record<TestRole, string>> = {};

const tag = randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase();

const countryId = `T${tag}`;
const cityId = `city-${tag}`;
const secondCityId = `city2-${tag}`;
const airlineId = `air-${tag}`;
const originAirportId = `org-${tag}`;
const destinationAirportId = `dst-${tag}`;
const sameCityAirportId = `same-${tag}`;

const originCode = `O${tag}`;
const destinationCode = `D${tag}`;

const outboundRouteId = `rd1-${tag}`;
const returnRouteId = `rd2-${tag}`;

const departureDate = dateInDays(5);
const returnDate = dateInDays(7);

let baseUrl = "";
let server: ReturnType<typeof app.listen>;

function dateInDays(days: number): Date {
  const date = new Date();

  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);

  return date;
}

function dateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function createTestUser(role: TestRole): Promise<void> {
  const user = await prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-${randomUUID()}@example.test`,
      passwordHash: "integration-test-unused",
      role,
    },
  });

  createdUserIds.push(user.id);

  const session = await createSession(user.id);

  cookies[role] = `${SESSION_COOKIE_NAME}=${session.token}`;
}

async function createTestFlight(input: {
  id: string;
  flightNo: string;
  originAirportId: string;
  destinationAirportId: string;
  route: string;
  departureDate: Date;
  departureTime: string;
  status: string;
}): Promise<void> {
  const flight = await prisma.flight.create({
    data: {
      ...input,
      airlineId,
      gate: "TEST-GATE",
    },
  });

  createdFlightIds.push(flight.id);
}

async function request(
  path: string,
  role?: TestRole,
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (role) {
    const cookie = cookies[role];

    if (cookie) {
      headers.Cookie = cookie;
    }
  }

  return fetch(`${baseUrl}${path}`, { headers });
}

async function readError(response: Response): Promise<string | undefined> {
  const payload = await response.json() as {
    error?: { code?: string };
  };

  return payload.error?.code;
}

function searchPath(
  overrides: Record<string, string> = {},
): string {
  const params = new URLSearchParams({
    originAirportId,
    destinationAirportId,
    departureDate: dateString(departureDate),
    ...overrides,
  });

  return `/passenger/flights?${params.toString()}`;
}

before(async () => {
  await prisma.country.create({
    data: {
      id: countryId,
      name: `Test Country ${tag}`,
    },
  });

  await prisma.city.createMany({
    data: [
      {
        id: cityId,
        name: `Test City One ${tag}`,
        countryId,
      },
      {
        id: secondCityId,
        name: `Test City Two ${tag}`,
        countryId,
      },
    ],
  });

  await prisma.airline.create({
    data: {
      id: airlineId,
      code: `T${tag}`,
      name: `Test Airline ${tag}`,
      countryId,
    },
  });

  await prisma.airport.createMany({
    data: [
      {
        id: originAirportId,
        code: originCode,
        name: `Test Origin ${tag}`,
        cityId,
      },
      {
        id: destinationAirportId,
        code: destinationCode,
        name: `Test Destination ${tag}`,
        cityId: secondCityId,
      },
      {
        id: sameCityAirportId,
        code: `S${tag}`,
        name: `Test Same City Airport ${tag}`,
        cityId,
      },
    ],
  });

  await prisma.routeDuration.createMany({
    data: [
      {
        id: outboundRouteId,
        originAirportId,
        destinationAirportId,
        durationMinutes: 90,
      },
      {
        id: returnRouteId,
        originAirportId: destinationAirportId,
        destinationAirportId: originAirportId,
        durationMinutes: 95,
      },
    ],
  });

  await createTestFlight({
    id: `out1-${tag}`,
    flightNo: `T${tag}01`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate,
    departureTime: "12:00",
    status: "SCHEDULED",
  });

  await createTestFlight({
    id: `out2-${tag}`,
    flightNo: `T${tag}02`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate,
    departureTime: "14:00",
    status: "DELAYED",
  });

  await createTestFlight({
    id: `out3-${tag}`,
    flightNo: `T${tag}03`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate,
    departureTime: "16:00",
    status: "CANCELLED",
  });

  await createTestFlight({
    id: `out4-${tag}`,
    flightNo: `T${tag}04`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate,
    departureTime: "18:00",
    status: "ARRIVED",
  });

  await createTestFlight({
    id: `ret1-${tag}`,
    flightNo: `T${tag}05`,
    originAirportId: destinationAirportId,
    destinationAirportId: originAirportId,
    route: `${destinationCode} > ${originCode}`,
    departureDate: returnDate,
    departureTime: "15:00",
    status: "SCHEDULED",
  });

  await createTestUser("ADMIN");
  await createTestUser("STAFF");
  await createTestUser("PASSENGER");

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
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  if (createdFlightIds.length > 0) {
    await prisma.flight.deleteMany({
      where: { id: { in: createdFlightIds } },
    });
  }

  await prisma.routeDuration.deleteMany({
    where: {
      id: {
        in: [outboundRouteId, returnRouteId],
      },
    },
  });

  await prisma.airport.deleteMany({
    where: {
      id: {
        in: [
          originAirportId,
          destinationAirportId,
          sameCityAirportId,
        ],
      },
    },
  });

  await prisma.airline.deleteMany({
    where: { id: airlineId },
  });

  await prisma.city.deleteMany({
    where: {
      id: {
        in: [cityId, secondCityId],
      },
    },
  });

  await prisma.country.deleteMany({
    where: { id: countryId },
  });

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
  }

  await prisma.$disconnect();
});

test("Unauthenticated users cannot access passenger options", async () => {
  const response = await request("/passenger/options");

  assert.equal(response.status, 401);
});

test("ADMIN cannot access passenger routes", async () => {
  const response = await request("/passenger/options", "ADMIN");

  assert.equal(response.status, 403);
});

test("STAFF cannot access passenger routes", async () => {
  const response = await request("/passenger/options", "STAFF");

  assert.equal(response.status, 403);
});

test("PASSENGER can retrieve airport options without personnel data", async () => {
  const response = await request("/passenger/options", "PASSENGER");

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    airports: Array<{
      id: string;
      code: string;
      name: string;
      city: {
        id: string;
        name: string;
        country: {
          id: string;
          name: string;
        };
      };
    }>;
  };

  const origin = payload.airports.find(
    (airport) => airport.id === originAirportId,
  );

  assert.ok(origin);
  assert.equal(origin.code, originCode);
  assert.equal(origin.city.id, cityId);
  assert.equal(origin.city.country.id, countryId);

  assert.deepEqual(
    Object.keys(origin).sort(),
    ["city", "code", "id", "name"],
  );
});

test("Passenger flight search requires all mandatory fields", async () => {
  const response = await request(
    "/passenger/flights",
    "PASSENGER",
  );

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "MISSING_SEARCH_FIELDS");
});

test("Passenger flight search rejects invalid dates", async () => {
  const response = await request(
    searchPath({ departureDate: "2026-02-30" }),
    "PASSENGER",
  );

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_DEPARTURE_DATE");
});

test("Passenger flight search rejects past departure dates", async () => {
  const response = await request(
    searchPath({ departureDate: dateString(dateInDays(-1)) }),
    "PASSENGER",
  );

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "PAST_DEPARTURE_DATE");
});

test("Passenger flight search rejects airports in the same city", async () => {
  const params = new URLSearchParams({
    originAirportId,
    destinationAirportId: sameCityAirportId,
    departureDate: dateString(departureDate),
  });

  const response = await request(
    `/passenger/flights?${params.toString()}`,
    "PASSENGER",
  );

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_ROUTE");
});

test("Passenger flight search rejects unknown airports", async () => {
  const params = new URLSearchParams({
    originAirportId: "unknown-airport",
    destinationAirportId,
    departureDate: dateString(departureDate),
  });

  const response = await request(
    `/passenger/flights?${params.toString()}`,
    "PASSENGER",
  );

  assert.equal(response.status, 404);
  assert.equal(await readError(response), "AIRPORT_NOT_FOUND");
});

test("PASSENGER can search future flights without receiving operational data", async () => {
  const response = await request(searchPath(), "PASSENGER");

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    outboundFlights: Array<Record<string, unknown>>;
    returnFlights: Array<Record<string, unknown>>;
  };

  assert.equal(payload.outboundFlights.length, 2);

  const flightNumbers = payload.outboundFlights.map(
    (flight) => flight.flightNo,
  );

  assert.ok(flightNumbers.includes(`T${tag}01`));
  assert.ok(flightNumbers.includes(`T${tag}02`));
  assert.ok(!flightNumbers.includes(`T${tag}03`));
  assert.ok(!flightNumbers.includes(`T${tag}04`));

  const flight = payload.outboundFlights[0]!;

  assert.equal(flight.durationMinutes, 90);
  assert.equal(flight.airline instanceof Object, true);
  assert.equal(flight.originAirport instanceof Object, true);
  assert.equal(flight.destinationAirport instanceof Object, true);

  assert.equal("gate" in flight, false);
  assert.equal("pilotId" in flight, false);
  assert.equal("pilot" in flight, false);
  assert.equal("crewAssignments" in flight, false);
});

test("Passenger can search outbound and return flights", async () => {
  const response = await request(
    searchPath({ returnDate: dateString(returnDate) }),
    "PASSENGER",
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    outboundFlights: Array<{ id: string }>;
    returnFlights: Array<{
      id: string;
      durationMinutes: number | null;
    }>;
  };

  assert.ok(payload.outboundFlights.length > 0);
  assert.equal(payload.returnFlights.length, 1);
  assert.equal(payload.returnFlights[0]!.id, `ret1-${tag}`);
  assert.equal(payload.returnFlights[0]!.durationMinutes, 95);
});

test("Passenger search rejects a return date before departure", async () => {
  const response = await request(
    searchPath({
      returnDate: dateString(dateInDays(2)),
    }),
    "PASSENGER",
  );

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_RETURN_DATE");
});