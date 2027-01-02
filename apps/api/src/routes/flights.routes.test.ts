
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  createSession,
  hashSessionToken,
  SESSION_COOKIE_NAME,
} from "../services/session.service.js";
import { runFlightOperations } from "../services/flight-operations.service.js";

const trustedOrigin = "http://localhost:5173";

type TestRole =
  | "SYSTEM_ADMIN"
  | "OPERATIONS_ADMIN"
  | "STAFF"
  | "PASSENGER";

const createdUserIds: string[] = [];
const createdFlightIds: string[] = [];
const createdFatigueTestFlightIds: string[] = [];
const createdFlightNumberTestIds: string[] = [];
const createdOvernightFlightIds: string[] = [];
const createdPersonnelIds: string[] = [];
const createdAircraftIds: string[] = [];
const createdRouteDurationIds: string[] = [];
const createdBookingIds: string[] = [];
const cookies: Partial<Record<TestRole, string>> = {};

interface TestActor {
  userId: string;
  email: string;
  sessionId: string;
}

const testActors: Partial<Record<TestRole, TestActor>> = {};

let baseUrl = "";
let server: ReturnType<typeof app.listen>;

let countryId = "";
let cityId = "";
let secondCityId = "";
let airlineId = "";
let originAirportId = "";
let destinationAirportId = "";
let sameCityAirportId = "";
let routeDurationId = "";
let pilotId = "";
let crewIds: string[] = [];
let airlineCode = "";
let departureDate = "";

function dateInDays(days: number): string {
  const date = new Date();

  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);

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

  const storedSession = await prisma.session.findUniqueOrThrow({
    where: {
      tokenHash: hashSessionToken(session.token),
    },
    select: {
      id: true,
    },
  });

  cookies[role] = `${SESSION_COOKIE_NAME}=${session.token}`;

  testActors[role] = {
    userId: user.id,
    email: user.email,
    sessionId: storedSession.id,
  };
}

async function request(
  path: string,
  options: {
    role?: TestRole;
    method?: string;
    origin?: string;
    body?: unknown;
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (options.role) {
    const cookie = cookies[options.role];

    if (cookie) {
      headers.Cookie = cookie;
    }
  }

  if (options.origin) {
    headers.Origin = options.origin;
  }

  let body: string | undefined;

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  return fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body,
  });
}

function makeFlightInput(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    airlineId,
    flightNumber: "0001",
    originAirportId,
    destinationAirportId,
    departureDate,
    departureTime: "12:00",
    gate: "A-01",
    pilotId,
    crewIds: [...crewIds],
    ...overrides,
  };
}

async function createFatigueTestPersonnel(
  role: "Pilot" | "Kabin Memuru",
  fatiguePoint: number,
): Promise<string> {
  const suffix = randomUUID()
    .replace(/-/g, "")
    .slice(0, 12);

  const id = `fat-${suffix}`;

  const origin = await prisma.airport.findUniqueOrThrow({
    where: { id: originAirportId },
    select: { code: true },
  });

  await prisma.personnel.create({
    data: {
      id,
      name: `Fatigue Test ${role} ${suffix}`,
      role,
      status: "AVAILABLE",
      fatiguePoint,
      currentAirportId: originAirportId,
      currentLocation: origin.code,
    },
  });

  createdPersonnelIds.push(id);

  return id;
}

async function createFatigueUpdateTestFlight(
  dayOffset: number,
  gate: string,
): Promise<{
  id: string;
  flightNumber: string;
  departureDate: string;
  gate: string;
}> {
  const suffix = randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase();

  const flightNumber = String(
    1000 + (Number.parseInt(suffix.slice(0, 4), 16) % 9000),
  );

  const scheduledDate = dateInDays(dayOffset);

  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber,
      departureDate: scheduledDate,
      departureTime: "12:00",
      gate,
    }),
  });

  assert.equal(
    response.status,
    201,
    await response.clone().text(),
  );

  const payload = await response.json() as {
    flight: { id: string };
  };

  createdFatigueTestFlightIds.push(payload.flight.id);

  return {
    id: payload.flight.id,
    flightNumber,
    departureDate: scheduledDate,
    gate,
  };
}

async function readError(response: Response): Promise<string | undefined> {
  const payload = await response.json() as {
    error?: { code?: string };
  };

  return payload.error?.code;
}

before(async () => {
  const tag = randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase();

countryId = `T${tag}`;
cityId = `city-${tag}`;
secondCityId = `city2-${tag}`;
airlineId = `air-${tag}`;
originAirportId = `org-${tag}`;
destinationAirportId = `dst-${tag}`;
sameCityAirportId = `same-${tag}`;
  routeDurationId = `rd-${tag}`;
  airlineCode = `T${tag}`;

  const originCode = `O${tag}`;
  const destinationCode = `D${tag}`;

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
      code: airlineCode,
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

  await prisma.routeDuration.create({
    data: {
      id: routeDurationId,
      originAirportId,
      destinationAirportId,
      durationMinutes: 90,
    },
  });

  pilotId = `pilot-${tag}`;
  crewIds = [`crew1-${tag}`, `crew2-${tag}`];

  await prisma.personnel.createMany({
    data: [
      {
        id: pilotId,
        name: `Test Pilot ${tag}`,
        role: "Pilot",
        status: "AVAILABLE",
        currentLocation: originCode,
        currentAirportId: originAirportId,
      },
      {
        id: crewIds[0],
        name: `Test Crew One ${tag}`,
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentLocation: originCode,
        currentAirportId: originAirportId,
      },
      {
        id: crewIds[1],
        name: `Test Crew Two ${tag}`,
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentLocation: originCode,
        currentAirportId: originAirportId,
      },
    ],
  });

  createdPersonnelIds.push(pilotId, ...crewIds);

await createTestUser("SYSTEM_ADMIN");
await createTestUser("OPERATIONS_ADMIN");
await createTestUser("STAFF");
await createTestUser("PASSENGER");

  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Could not determine test server address.");
  }

  baseUrl = `http://127.0.0.1:${(address as AddressInfo).port}`;

  departureDate = dateInDays(5);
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

  if (createdBookingIds.length > 0) {
    await prisma.booking.deleteMany({
      where: {
        id: {
          in: createdBookingIds,
        },
      },
    });
  }

  if (createdFlightIds.length > 0) {
    await prisma.flight.deleteMany({
      where: { id: { in: createdFlightIds } },
    });
  }

  if (createdFatigueTestFlightIds.length > 0) {
  await prisma.flight.deleteMany({
    where: {
      id: { in: createdFatigueTestFlightIds },
    },
  });
}

  if (createdFlightNumberTestIds.length > 0) {
  await prisma.flight.deleteMany({
    where: {
      id: { in: createdFlightNumberTestIds },
    },
  });
  if (createdOvernightFlightIds.length > 0) {
  await prisma.flight.deleteMany({
    where: {
      id: { in: createdOvernightFlightIds },
    },
  });
}
}

if (createdAircraftIds.length > 0) {
  await prisma.aircraft.deleteMany({
    where: { id: { in: createdAircraftIds } },
  });
}

  if (createdPersonnelIds.length > 0) {
    await prisma.personnel.deleteMany({
      where: { id: { in: createdPersonnelIds } },
    });
  }

  if (routeDurationId) {
    await prisma.routeDuration.deleteMany({
      where: { id: routeDurationId },
    });
  }

if (createdRouteDurationIds.length > 0) {
  await prisma.routeDuration.deleteMany({
    where: {
      id: { in: createdRouteDurationIds },
    },
  });
}

  if (originAirportId && destinationAirportId) {
    await prisma.airport.deleteMany({
      where: {
        id: {
          in: [originAirportId, destinationAirportId, sameCityAirportId],
        },
      },
    });
  }

  if (airlineId) {
    await prisma.airline.deleteMany({
      where: { id: airlineId },
    });
  }

if (cityId && secondCityId) {
  await prisma.city.deleteMany({
    where: {
      id: {
        in: [cityId, secondCityId],
      },
    },
  });
}

  if (countryId) {
    await prisma.country.deleteMany({
      where: { id: countryId },
    });
  }

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
  }

  await prisma.$disconnect();
});

test("Unauthenticated users cannot list flights", async () => {
  const response = await request("/flights");

  assert.equal(response.status, 401);
});

test("Short flight numbers are padded to four digits", async () => {
  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "27",
      departureDate: dateInDays(30),
      departureTime: "10:00",
      gate: "N-27",
    }),
  });

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    flight: {
      id: string;
      flightNo: string;
    };
  };

createdFlightNumberTestIds.push(payload.flight.id);

  assert.equal(payload.flight.flightNo, `${airlineCode}-0027`);

  const duplicateResponse = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0027",
      departureDate: dateInDays(31),
      departureTime: "11:00",
      gate: "N-28",
    }),
  });

  assert.equal(duplicateResponse.status, 409);
  assert.equal(
    await readError(duplicateResponse),
    "DUPLICATE_FLIGHT_NUMBER",
  );
});

test("Flight number 9999 is accepted", async () => {
  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "9999",
      departureDate: dateInDays(32),
      departureTime: "12:00",
      gate: "N-99",
    }),
  });

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    flight: {
      id: string;
      flightNo: string;
    };
  };

createdFlightNumberTestIds.push(payload.flight.id);

  assert.equal(payload.flight.flightNo, `${airlineCode}-9999`);
});

test("Flight numbers above 9999 and non-numeric values are rejected", async () => {
  for (const flightNumber of ["10000", "AB27", "-1"]) {
    const response = await request("/flights", {
      role: "STAFF",
      method: "POST",
      origin: trustedOrigin,
      body: makeFlightInput({ flightNumber }),
    });

    assert.equal(response.status, 400, `Expected ${flightNumber} to be rejected`);
    assert.equal(
      await readError(response),
      "INVALID_FLIGHT_NUMBER",
    );
  }
});

test("PASSENGER cannot access flight management", async () => {
  const response = await request("/flights", {
    role: "PASSENGER",
  });

  assert.equal(response.status, 403);
});

test("STAFF can list flights", async () => {
  const response = await request("/flights", {
    role: "STAFF",
  });

  assert.equal(response.status, 200);
});

test("Flight options include the test airline and airports", async () => {
  const response = await request("/flights/options", {
    role: "STAFF",
  });

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    airlines: Array<{ id: string }>;
    airports: Array<{ id: string }>;
    pilots: Array<{ id: string }>;
    cabinCrew: Array<{ id: string }>;
  };

  assert.ok(payload.airlines.some((item) => item.id === airlineId));
  assert.ok(payload.airports.some((item) => item.id === originAirportId));
  assert.ok(payload.pilots.some((item) => item.id === pilotId));

  for (const crewId of crewIds) {
    assert.ok(payload.cabinCrew.some((item) => item.id === crewId));
  }
});

test("PASSENGER cannot create flights", async () => {
  const response = await request("/flights", {
    role: "PASSENGER",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput(),
  });

  assert.equal(response.status, 403);
});

test("Flight creation rejects requests without a trusted Origin", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    body: makeFlightInput(),
  });

  assert.equal(response.status, 403);
  assert.equal(await readError(response), "UNTRUSTED_ORIGIN");
});

test("PASSENGER cannot run flight operations", async () => {
  const response = await request("/flights/operations/run", {
    role: "PASSENGER",
    method: "POST",
    origin: trustedOrigin,
    body: {
      today: dateInDays(0),
      currentMinutes: 600,
    },
  });

  assert.equal(response.status, 403);
});

test("Flight operations reject requests without a trusted Origin", async () => {
  const response = await request("/flights/operations/run", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    body: {
      today: dateInDays(0),
      currentMinutes: 600,
    },
  });

  assert.equal(response.status, 403);
  assert.equal(await readError(response), "UNTRUSTED_ORIGIN");
});

test("Flight operations reject invalid local clock values", async () => {
  const response = await request("/flights/operations/run", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: {
      today: "2026-02-30",
      currentMinutes: 600,
    },
  });

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_LOCAL_CLOCK");
});

test("Flight creation validates required fields", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: {},
  });

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "MISSING_FIELDS");
});

test("Flight creation rejects past departure dates", async () => {
  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0822",
      departureDate: dateInDays(-1),
      departureTime: "12:00",
      gate: "Y-83",
    }),
  });

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "DEPARTURE_IN_PAST");
});

test("Flight creation rejects past departure times on the current date", async () => {
  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0823",
      departureDate: dateInDays(0),
      departureTime: "00:00",
      gate: "Y-84",
    }),
  });

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "DEPARTURE_IN_PAST");
});

test("STAFF can create a valid flight", async () => {
  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
  flightNumber: "0000",
}),
  });

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    flight: {
      id: string;
      flightNo: string;
      status: string;
    };
  };

  createdFlightIds.push(payload.flight.id);

  assert.equal(payload.flight.flightNo, `${airlineCode}-0001`);
  assert.equal(payload.flight.status, "SCHEDULED");
});

test("Flight creation rejects pilots with unknown location", async () => {
  const unknownPilotId =
  `up-${randomUUID().replace(/-/g, "").slice(0, 10)}`;

  await prisma.personnel.create({
    data: {
      id: unknownPilotId,
      name: "Unknown Location Test Pilot",
      role: "Pilot",
      status: "AVAILABLE",
      currentAirportId: null,
      currentLocation: null,
    },
  });

  createdPersonnelIds.push(unknownPilotId);

  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0711",
      departureDate: dateInDays(15),
      departureTime: "12:00",
      gate: "C-11",
      pilotId: unknownPilotId,
    }),
  });

  assert.equal(response.status, 409);
  assert.equal(
    await readError(response),
    "PERSONNEL_LOCATION_UNKNOWN",
  );
});

test("Flight creation rejects cabin crew with unknown location", async () => {
  const unknownCrewId =
  `uc-${randomUUID().replace(/-/g, "").slice(0, 10)}`;

  await prisma.personnel.create({
    data: {
      id: unknownCrewId,
      name: "Unknown Location Test Crew",
      role: "Kabin Memuru",
      status: "AVAILABLE",
      currentAirportId: null,
      currentLocation: null,
    },
  });

  createdPersonnelIds.push(unknownCrewId);

  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0712",
      departureDate: dateInDays(16),
      departureTime: "12:00",
      gate: "C-12",
      crewIds: [unknownCrewId, crewIds[0]],
    }),
  });

  assert.equal(response.status, 409);
  assert.equal(
    await readError(response),
    "PERSONNEL_LOCATION_UNKNOWN",
  );
});

test("Flights between airports in the same city are rejected", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0002",
      destinationAirportId: sameCityAirportId,
      departureTime: "17:00",
      gate: "B-03",
    }),
  });

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_ROUTE");
});

test("Duplicate active flight numbers are rejected", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
body: makeFlightInput({
  flightNumber: "0",
  departureTime: "16:00",
  gate: "B-01",
}),
  });

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "DUPLICATE_FLIGHT_NUMBER");
});

test("Gate time conflicts are rejected", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0002",
      departureTime: "12:30",
    }),
  });

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "GATE_CONFLICT");
});

test("Personnel schedule conflicts are rejected", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0003",
      departureTime: "13:00",
      gate: "B-02",
    }),
  });

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "PERSONNEL_SCHEDULE_CONFLICT");
});

test("Personnel with fatigue below 80 can be assigned without approval", async () => {
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 79);

  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0781",
      departureDate: dateInDays(41),
      departureTime: "12:00",
      gate: "F-81",
      pilotId: fatiguePilotId,
    }),
  });

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    flight: { id: string };
  };

  createdFatigueTestFlightIds.push(payload.flight.id);

  const approvals = await prisma.personnelFatigueApproval.findMany({
    where: { flightId: payload.flight.id },
  });

  assert.equal(approvals.length, 0);
});

test("STAFF cannot assign personnel with fatigue of 80 or higher", async () => {
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 80);
  const previousApprovalCount =
    await prisma.personnelFatigueApproval.count();

  const response = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0782",
      departureDate: dateInDays(42),
      departureTime: "12:00",
      gate: "F-82",
      pilotId: fatiguePilotId,
    }),
  });

  assert.equal(response.status, 403);
  assert.equal(
    await readError(response),
    "FATIGUE_APPROVAL_FORBIDDEN",
  );

  assert.equal(
    await prisma.personnelFatigueApproval.count(),
    previousApprovalCount,
  );
});

test("Manager cannot approve high-fatigue personnel without a reason", async () => {
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 80);
  const previousApprovalCount =
    await prisma.personnelFatigueApproval.count();

  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0783",
      departureDate: dateInDays(43),
      departureTime: "12:00",
      gate: "F-83",
      pilotId: fatiguePilotId,
    }),
  });

  assert.equal(response.status, 400);
  assert.equal(
    await readError(response),
    "FATIGUE_APPROVAL_REASON_REQUIRED",
  );

  assert.equal(
    await prisma.personnelFatigueApproval.count(),
    previousApprovalCount,
  );
});

test("SYSTEM_ADMIN can approve a high-fatigue pilot with a reason", async () => {
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 80);
  const actor = testActors.SYSTEM_ADMIN;

  assert.ok(actor);

  const reason = "Approved due to operational staffing requirements.";

  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0784",
      departureDate: dateInDays(44),
      departureTime: "12:00",
      gate: "F-84",
      pilotId: fatiguePilotId,
      fatigueApprovalReason: reason,
    }),
  });

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    flight: {
      id: string;
      flightNo: string;
    };
  };

  createdFatigueTestFlightIds.push(payload.flight.id);

  const approval = await prisma.personnelFatigueApproval.findFirstOrThrow({
    where: {
      flightId: payload.flight.id,
      personnelId: fatiguePilotId,
    },
  });

  assert.equal(approval.flightNo, payload.flight.flightNo);
  assert.equal(approval.personnelName.startsWith("Fatigue Test Pilot"), true);
  assert.equal(approval.approverUserId, actor.userId);
  assert.equal(approval.approverEmail, actor.email);
  assert.equal(approval.approverRole, "SYSTEM_ADMIN");
  assert.equal(approval.approverSessionId, actor.sessionId);
  assert.equal(approval.approvedFatiguePoint, 80);
  assert.equal(approval.reason, reason);
});

test("OPERATIONS_ADMIN can approve multiple high-fatigue personnel separately", async () => {
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 82);
  const fatigueCrewOneId = await createFatigueTestPersonnel("Kabin Memuru", 84);
  const fatigueCrewTwoId = await createFatigueTestPersonnel("Kabin Memuru", 86);

  const actor = testActors.OPERATIONS_ADMIN;

  assert.ok(actor);

  const reason = "Approved for operational continuity.";

  const response = await request("/flights", {
    role: "OPERATIONS_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0785",
      departureDate: dateInDays(45),
      departureTime: "12:00",
      gate: "F-85",
      pilotId: fatiguePilotId,
      crewIds: [fatigueCrewOneId, fatigueCrewTwoId],
      fatigueApprovalReason: reason,
    }),
  });

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    flight: {
      id: string;
    };
  };

  createdFatigueTestFlightIds.push(payload.flight.id);

  const approvals = await prisma.personnelFatigueApproval.findMany({
    where: { flightId: payload.flight.id },
  });

  assert.equal(approvals.length, 3);

  const expectedPersonnel = [
    { id: fatiguePilotId, fatigue: 82 },
    { id: fatigueCrewOneId, fatigue: 84 },
    { id: fatigueCrewTwoId, fatigue: 86 },
  ];

  for (const expected of expectedPersonnel) {
    const approval = approvals.find(
      (item) => item.personnelId === expected.id,
    );

    assert.ok(approval);
    assert.equal(approval.approvedFatiguePoint, expected.fatigue);
    assert.equal(approval.approverUserId, actor.userId);
    assert.equal(approval.approverEmail, actor.email);
    assert.equal(approval.approverRole, "OPERATIONS_ADMIN");
    assert.equal(approval.approverSessionId, actor.sessionId);
    assert.equal(approval.reason, reason);
  }
});

test("STAFF cannot assign high-fatigue personnel when updating a flight", async () => {
  const flight = await createFatigueUpdateTestFlight(51, "H-91");
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 80);

  const previousApprovalCount =
    await prisma.personnelFatigueApproval.count();

  const response = await request(
    `/flights/${encodeURIComponent(flight.id)}`,
    {
      role: "STAFF",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        flightNumber: flight.flightNumber,
        departureDate: flight.departureDate,
        departureTime: "12:00",
        gate: flight.gate,
        pilotId: fatiguePilotId,
      }),
    },
  );

  assert.equal(
    response.status,
    403,
    await response.clone().text(),
  );

  assert.equal(
    await readError(response),
    "FATIGUE_APPROVAL_FORBIDDEN",
  );

  assert.equal(
    await prisma.personnelFatigueApproval.count(),
    previousApprovalCount,
  );
});

test("Manager cannot approve high-fatigue personnel without a reason when updating a flight", async () => {
  const flight = await createFatigueUpdateTestFlight(52, "H-92");
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 80);

  const previousApprovalCount =
    await prisma.personnelFatigueApproval.count();

  const response = await request(
    `/flights/${encodeURIComponent(flight.id)}`,
    {
      role: "SYSTEM_ADMIN",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        flightNumber: flight.flightNumber,
        departureDate: flight.departureDate,
        departureTime: "12:00",
        gate: flight.gate,
        pilotId: fatiguePilotId,
      }),
    },
  );

  assert.equal(
    response.status,
    400,
    await response.clone().text(),
  );

  assert.equal(
    await readError(response),
    "FATIGUE_APPROVAL_REASON_REQUIRED",
  );

  assert.equal(
    await prisma.personnelFatigueApproval.count(),
    previousApprovalCount,
  );
});

test("SYSTEM_ADMIN can approve high-fatigue personnel when updating a flight", async () => {
  const flight = await createFatigueUpdateTestFlight(53, "H-93");
  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 80);
  const actor = testActors.SYSTEM_ADMIN;

  assert.ok(actor);

  const reason = "Approved after reviewing operational staffing requirements.";

  const previousApprovalCount =
    await prisma.personnelFatigueApproval.count();

  const response = await request(
    `/flights/${encodeURIComponent(flight.id)}`,
    {
      role: "SYSTEM_ADMIN",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        flightNumber: flight.flightNumber,
        departureDate: flight.departureDate,
        departureTime: "12:00",
        gate: flight.gate,
        pilotId: fatiguePilotId,
        fatigueApprovalReason: reason,
      }),
    },
  );

  assert.equal(
    response.status,
    200,
    await response.clone().text(),
  );

  const approval = await prisma.personnelFatigueApproval.findFirstOrThrow({
    where: {
      flightId: flight.id,
      personnelId: fatiguePilotId,
    },
  });

  assert.equal(approval.approverUserId, actor.userId);
  assert.equal(approval.approverEmail, actor.email);
  assert.equal(approval.approverRole, "SYSTEM_ADMIN");
  assert.equal(approval.approverSessionId, actor.sessionId);
  assert.equal(approval.approvedFatiguePoint, 80);
  assert.equal(approval.reason, reason);

  assert.equal(
    await prisma.personnelFatigueApproval.count(),
    previousApprovalCount + 1,
  );
});

test("OPERATIONS_ADMIN can approve multiple high-fatigue personnel when updating a flight", async () => {
  const flight = await createFatigueUpdateTestFlight(54, "H-94");

  const fatiguePilotId = await createFatigueTestPersonnel("Pilot", 82);
  const fatigueCrewOneId = await createFatigueTestPersonnel("Kabin Memuru", 84);
  const fatigueCrewTwoId = await createFatigueTestPersonnel("Kabin Memuru", 86);

  const actor = testActors.OPERATIONS_ADMIN;

  assert.ok(actor);

  const reason = "Approved for operational continuity after reviewing crew fatigue.";

  const previousApprovalCount =
    await prisma.personnelFatigueApproval.count();

  const response = await request(
    `/flights/${encodeURIComponent(flight.id)}`,
    {
      role: "OPERATIONS_ADMIN",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        flightNumber: flight.flightNumber,
        departureDate: flight.departureDate,
        departureTime: "12:00",
        gate: flight.gate,
        pilotId: fatiguePilotId,
        crewIds: [fatigueCrewOneId, fatigueCrewTwoId],
        fatigueApprovalReason: reason,
      }),
    },
  );

  assert.equal(
    response.status,
    200,
    await response.clone().text(),
  );

  const approvals = await prisma.personnelFatigueApproval.findMany({
    where: { flightId: flight.id },
  });

  assert.equal(approvals.length, 3);
  assert.equal(
    await prisma.personnelFatigueApproval.count(),
    previousApprovalCount + 3,
  );

  const expectedPersonnel = [
    { id: fatiguePilotId, fatigue: 82 },
    { id: fatigueCrewOneId, fatigue: 84 },
    { id: fatigueCrewTwoId, fatigue: 86 },
  ];

  for (const expected of expectedPersonnel) {
    const approval = approvals.find(
      (item) => item.personnelId === expected.id,
    );

    assert.ok(approval);

    assert.equal(approval.approverUserId, actor.userId);
    assert.equal(approval.approverEmail, actor.email);
    assert.equal(approval.approverRole, "OPERATIONS_ADMIN");
    assert.equal(approval.approverSessionId, actor.sessionId);
    assert.equal(approval.approvedFatiguePoint, expected.fatigue);
    assert.equal(approval.reason, reason);
  }
});

test("Personnel availability returns location, schedule and fatigue states", async () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);

  const ids = {
    availablePilot: `avp-${suffix}`,
    mismatchPilot: `msp-${suffix}`,
    unknownPilot: `ukp-${suffix}`,
    availableCrew: `avc-${suffix}`,
    mismatchCrew: `msc-${suffix}`,
    unknownCrew: `ukc-${suffix}`,
  };

  const origin = await prisma.airport.findUniqueOrThrow({
    where: { id: originAirportId },
    select: { code: true },
  });

  await prisma.personnel.createMany({
    data: [
      {
        id: ids.availablePilot,
        name: "Availability Test Available Pilot",
        role: "Pilot",
        status: "AVAILABLE",
        fatiguePoint: 80,
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: ids.mismatchPilot,
        name: "Availability Test Mismatch Pilot",
        role: "Pilot",
        status: "AVAILABLE",
        currentAirportId: destinationAirportId,
      },
      {
        id: ids.unknownPilot,
        name: "Availability Test Unknown Pilot",
        role: "Pilot",
        status: "AVAILABLE",
        currentAirportId: null,
        currentLocation: null,
      },
      {
        id: ids.availableCrew,
        name: "Availability Test Available Crew",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: ids.mismatchCrew,
        name: "Availability Test Mismatch Crew",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: destinationAirportId,
      },
      {
        id: ids.unknownCrew,
        name: "Availability Test Unknown Crew",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: null,
        currentLocation: null,
      },
    ],
  });

  createdPersonnelIds.push(...Object.values(ids));

  const response = await request("/flights/personnel-availability", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: {
      originAirportId,
      destinationAirportId,
      departureDate,
      departureTime: "13:00",
    },
  });

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    pilots: Array<{
      id: string;
      availabilityStatus: string;
      fatigueWarning: boolean;
    }>;
    cabinCrew: Array<{
      id: string;
      availabilityStatus: string;
      fatigueWarning: boolean;
    }>;
  };

  const pilot = (id: string) =>
    payload.pilots.find((person) => person.id === id);

  const crew = (id: string) =>
    payload.cabinCrew.find((person) => person.id === id);

  assert.equal(pilot(pilotId)?.availabilityStatus, "BUSY");
  assert.equal(crew(crewIds[0])?.availabilityStatus, "BUSY");

  assert.equal(
    pilot(ids.availablePilot)?.availabilityStatus,
    "AVAILABLE",
  );
  assert.equal(pilot(ids.availablePilot)?.fatigueWarning, true);

  assert.equal(
    pilot(ids.mismatchPilot)?.availabilityStatus,
    "LOCATION_MISMATCH",
  );
  assert.equal(
    pilot(ids.unknownPilot)?.availabilityStatus,
    "LOCATION_UNKNOWN",
  );

  assert.equal(
    crew(ids.availableCrew)?.availabilityStatus,
    "AVAILABLE",
  );
  assert.equal(
    crew(ids.mismatchCrew)?.availabilityStatus,
    "LOCATION_MISMATCH",
  );
  assert.equal(
    crew(ids.unknownCrew)?.availabilityStatus,
    "LOCATION_UNKNOWN",
  );
});

test("Personnel availability detects cross-midnight flight conflicts", async () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);

  const overnightPilotId = `nightp-${suffix}`;
  const overnightCrewIds = [
    `nightc1-${suffix}`,
    `nightc2-${suffix}`,
  ];
  const overnightFlightId = `night-${suffix}`;

  const [origin, destination] = await Promise.all([
    prisma.airport.findUniqueOrThrow({
      where: { id: originAirportId },
      select: { code: true },
    }),
    prisma.airport.findUniqueOrThrow({
      where: { id: destinationAirportId },
      select: { code: true },
    }),
  ]);

  await prisma.personnel.createMany({
    data: [
      {
        id: overnightPilotId,
        name: "Cross Midnight Test Pilot",
        role: "Pilot",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: overnightCrewIds[0],
        name: "Cross Midnight Test Crew One",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: overnightCrewIds[1],
        name: "Cross Midnight Test Crew Two",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
    ],
  });

  createdPersonnelIds.push(
    overnightPilotId,
    ...overnightCrewIds,
  );

  // Existing flight departs at 23:30.
  await prisma.flight.create({
    data: {
      id: overnightFlightId,
      flightNo: `NIGHT-${suffix}`,
      route: `${origin.code} > ${destination.code}`,
      departureDate: new Date(`${departureDate}T00:00:00.000Z`),
      departureTime: "23:30",
      gate: "Y-81",
      status: "SCHEDULED",
      airlineId,
      originAirportId,
      destinationAirportId,
      pilotId: overnightPilotId,
    },
  });

  createdOvernightFlightIds.push(overnightFlightId);

  await prisma.flightCrewAssignment.createMany({
    data: overnightCrewIds.map((personnelId) => ({
      flightId: overnightFlightId,
      personnelId,
    })),
  });

  // The following flight departs the next day at 00:30.
  const nextDate = dateInDays(6);

  const availabilityResponse = await request(
    "/flights/personnel-availability",
    {
      role: "STAFF",
      method: "POST",
      origin: trustedOrigin,
      body: {
        originAirportId,
        destinationAirportId,
        departureDate: nextDate,
        departureTime: "00:30",
      },
    },
  );

  assert.equal(availabilityResponse.status, 200);

  const payload = await availabilityResponse.json() as {
    pilots: Array<{
      id: string;
      availabilityStatus: string;
    }>;
    cabinCrew: Array<{
      id: string;
      availabilityStatus: string;
    }>;
  };

  assert.equal(
    payload.pilots.find(
      (person) => person.id === overnightPilotId,
    )?.availabilityStatus,
    "BUSY",
  );

  for (const crewId of overnightCrewIds) {
    assert.equal(
      payload.cabinCrew.find(
        (person) => person.id === crewId,
      )?.availabilityStatus,
      "BUSY",
    );
  }

  // The backend must also reject the conflicting assignment.
  const createResponse = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0821",
      departureDate: nextDate,
      departureTime: "00:30",
      gate: "Y-82",
      pilotId: overnightPilotId,
      crewIds: overnightCrewIds,
    }),
  });

  assert.equal(createResponse.status, 409);
  assert.equal(
    await readError(createResponse),
    "PERSONNEL_SCHEDULE_CONFLICT",
  );
});

test("Flight details can be retrieved", async () => {
  assert.ok(createdFlightIds[0]);

  const response = await request(
    `/flights/${encodeURIComponent(createdFlightIds[0])}`,
    { role: "STAFF" },
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    flightNo: string;
    crew: Array<{ id: string }>;
  };

  assert.equal(payload.flightNo, `${airlineCode}-0001`);
  assert.equal(payload.crew.length, 2);
});

test("STAFF can update a future scheduled flight", async () => {
  const response = await request(
    `/flights/${encodeURIComponent(createdFlightIds[0])}`,
    {
      role: "STAFF",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        departureTime: "18:00",
        gate: "C-01",
      }),
    },
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    flight: { departureTime: string; gate: string | null };
  };

  assert.equal(payload.flight.departureTime, "18:00");
  assert.equal(payload.flight.gate, "C-01");
});

test("Invalid flight status transitions are rejected", async () => {
  const response = await request(
    `/flights/${encodeURIComponent(createdFlightIds[0])}/status`,
    {
      role: "SYSTEM_ADMIN",
      method: "PATCH",
      origin: trustedOrigin,
      body: { status: "ARRIVED" },
    },
  );

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "INVALID_STATUS_TRANSITION");
});

test("Valid flight status transitions are accepted", async () => {
  const flightId = createdFlightIds[0];
const statusTestAircraft = await prisma.aircraft.create({
  data: {
    registration: `MAN${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
    manufacturer: "Test Manufacturer",
    model: "Manual Arrival Test Aircraft",
    currentAirportId: originAirportId,
  },
});

createdAircraftIds.push(statusTestAircraft.id);

await prisma.flightAircraft.create({
  data: {
    flightId,
    aircraftId: statusTestAircraft.id,
  },
});

  for (const status of ["BOARDING", "DEPARTED", "ARRIVED"]) {
    const response = await request(
      `/flights/${encodeURIComponent(flightId)}/status`,
      {
        role: "SYSTEM_ADMIN",
        method: "PATCH",
        origin: trustedOrigin,
        body: { status },
      },
    );

    assert.equal(response.status, 200);

    const payload = await response.json() as {
      flight: { status: string };
    };

    assert.equal(payload.flight.status, status);

    if (status === "BOARDING" || status === "DEPARTED") {
  const persistedFlight = await prisma.flight.findUniqueOrThrow({
    where: { id: flightId },
    select: { actualDepartureAt: true },
  });

  if (status === "BOARDING") {
    assert.equal(persistedFlight.actualDepartureAt, null);
  } else {
    assert.ok(persistedFlight.actualDepartureAt instanceof Date);
  }
}
  }

  const updatedAircraft = await prisma.aircraft.findUniqueOrThrow({
    where: {
      id: statusTestAircraft.id,
    },
  });

  assert.equal(
    updatedAircraft.currentAirportId,
    destinationAirportId,
  );

  const origin = await prisma.airport.findUnique({
    where: { id: originAirportId },
    select: { code: true },
  });

  assert.ok(origin);

  await prisma.personnel.updateMany({
    where: {
      id: {
        in: [pilotId, ...crewIds],
      },
    },
    data: {
      currentAirportId: originAirportId,
      currentLocation: origin.code,
      dailyFlightHours: 0,
      fatiguePoint: 0,
      status: "AVAILABLE",
      risk: null,
      lastDecayTime: null,
    },
  });
});

test("Arrived flights cannot be edited", async () => {
  const response = await request(
    `/flights/${encodeURIComponent(createdFlightIds[0])}`,
    {
      role: "SYSTEM_ADMIN",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        departureTime: "19:00",
        gate: "C-02",
      }),
    },
  );

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "FLIGHT_LOCKED");
});

test("Scheduled flights can be cancelled", async () => {
  const response = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0002",
      departureDate: dateInDays(6),
      gate: "A-02",
    }),
  });

  assert.equal(response.status, 201);

  const created = await response.json() as {
    flight: { id: string };
  };

  createdFlightIds.push(created.flight.id);

  const cancelResponse = await request(
    `/flights/${encodeURIComponent(created.flight.id)}/status`,
    {
      role: "SYSTEM_ADMIN",
      method: "PATCH",
      origin: trustedOrigin,
      body: { status: "CANCELLED" },
    },
  );

  assert.equal(cancelResponse.status, 200);

  const cancelled = await cancelResponse.json() as {
    flight: { status: string };
  };

  assert.equal(cancelled.flight.status, "CANCELLED");
});

test("All operation includes active and completed flights", async () => {
  const response = await request(
  `/flights?search=${encodeURIComponent(airlineCode)}&pageSize=50`,
  {
    role: "STAFF",
  });

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    flights: Array<{ id: string }>;
  };

  assert.ok(
    payload.flights.some(
      (flight) => flight.id === createdFlightIds[0],
    ),
  );

  assert.ok(
    payload.flights.some(
      (flight) => flight.id === createdFlightIds[1],
    ),
  );
});

test("Active operation excludes terminal flights", async () => {
  const response = await request("/flights?operation=active", {
    role: "STAFF",
  });

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    flights: Array<{ id: string }>;
  };

  assert.equal(
    payload.flights.some(
      (flight) => createdFlightIds.includes(flight.id),
    ),
    false,
  );
});

test("Completed operation returns terminal flights", async () => {
  const response = await request(
  `/flights?operation=completed&search=${encodeURIComponent(airlineCode)}&pageSize=50`,
  {
    role: "STAFF",
  });

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    flights: Array<{ id: string }>;
  };

  assert.ok(
    payload.flights.some(
      (flight) => flight.id === createdFlightIds[0],
    ),
  );

  assert.ok(
    payload.flights.some(
      (flight) => flight.id === createdFlightIds[1],
    ),
  );
});

test("Invalid operation filters are rejected", async () => {
  const response = await request("/flights?operation=unknown", {
    role: "STAFF",
  });

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_OPERATION");
});

test("Flight summary is independent of filters and pagination", async () => {
  const response = await request("/flights?page=1&pageSize=1", {
    role: "STAFF",
  });

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    summary: {
      totalFlights: number;
      onTimeFlights: number;
      cancelledOrDelayedFlights: number;
    };
  };

  assert.ok(Number.isInteger(payload.summary.totalFlights));
  assert.ok(Number.isInteger(payload.summary.onTimeFlights));
  assert.ok(Number.isInteger(payload.summary.cancelledOrDelayedFlights));

  assert.ok(payload.summary.totalFlights >= 2);
  assert.ok(payload.summary.onTimeFlights >= 1);
  assert.ok(payload.summary.cancelledOrDelayedFlights >= 1);

  const activeResponse = await request(
    "/flights?operation=active&page=1&pageSize=1",
    { role: "STAFF" },
  );

  assert.equal(activeResponse.status, 200);

  const activePayload = await activeResponse.json() as {
    summary: {
      totalFlights: number;
      onTimeFlights: number;
      cancelledOrDelayedFlights: number;
    };
  };

  assert.deepEqual(activePayload.summary, payload.summary);

  const completedResponse = await request(
    "/flights?operation=completed&page=1&pageSize=1",
    { role: "STAFF" },
  );

  assert.equal(completedResponse.status, 200);

  const completedPayload = await completedResponse.json() as {
    summary: {
      totalFlights: number;
      onTimeFlights: number;
      cancelledOrDelayedFlights: number;
    };
  };

  assert.deepEqual(completedPayload.summary, payload.summary);
});

test("Arrived flights cannot be deleted", async () => {
  const response = await request(
    `/flights/${encodeURIComponent(createdFlightIds[0])}`,
    {
      role: "SYSTEM_ADMIN",
      method: "DELETE",
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "FLIGHT_LOCKED");
});

test("Future scheduled flights can be deleted", async () => {
  const createResponse = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0099",
      departureDate: dateInDays(10),
      departureTime: "20:00",
      gate: "Z-99",
    }),
  });

  assert.equal(createResponse.status, 201);

  const created = await createResponse.json() as {
    flight: { id: string };
  };

  createdFlightIds.push(created.flight.id);

  const deleteResponse = await request(
    `/flights/${encodeURIComponent(created.flight.id)}`,
    {
      role: "SYSTEM_ADMIN",
      method: "DELETE",
      origin: trustedOrigin,
    },
  );

  assert.equal(deleteResponse.status, 204);

  const detailsResponse = await request(
    `/flights/${encodeURIComponent(created.flight.id)}`,
    { role: "STAFF" },
  );

  assert.equal(detailsResponse.status, 404);
});

test("Arriving a flight updates assigned personnel location and fatigue", async () => {
  const origin = await prisma.airport.findUnique({
    where: { id: originAirportId },
    select: { code: true },
  });

  const destination = await prisma.airport.findUnique({
    where: { id: destinationAirportId },
    select: { code: true },
  });

  assert.ok(origin);
  assert.ok(destination);

  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);

  const arrivalPilotId = `ap-${suffix}`;
  const arrivalCrewIds = [`ac1-${suffix}`, `ac2-${suffix}`];

  await prisma.personnel.createMany({
    data: [
      {
        id: arrivalPilotId,
        name: "Arrival Test Pilot",
        role: "Pilot",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: arrivalCrewIds[0],
        name: "Arrival Test Crew One",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: arrivalCrewIds[1],
        name: "Arrival Test Crew Two",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
    ],
  });

  createdPersonnelIds.push(arrivalPilotId, ...arrivalCrewIds);

  const createResponse = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0098",
      departureDate: dateInDays(12),
      departureTime: "12:00",
      gate: "Y-98",
      pilotId: arrivalPilotId,
      crewIds: arrivalCrewIds,
    }),
  });

  assert.equal(createResponse.status, 201);

  const created = await createResponse.json() as {
    flight: { id: string };
  };

  createdFlightIds.push(created.flight.id);

  for (const status of ["BOARDING", "DEPARTED", "ARRIVED"]) {
    const response = await request(
      `/flights/${encodeURIComponent(created.flight.id)}/status`,
      {
        role: "SYSTEM_ADMIN",
        method: "PATCH",
        origin: trustedOrigin,
        body: { status },
      },
    );

    assert.equal(response.status, 200);
  }

  const personnel = await prisma.personnel.findMany({
    where: {
      id: {
        in: [arrivalPilotId, ...arrivalCrewIds],
      },
    },
  });

  assert.equal(personnel.length, 3);

  for (const person of personnel) {
    assert.equal(person.currentAirportId, destinationAirportId);
    assert.equal(person.currentLocation, destination.code);
    assert.equal(person.dailyFlightHours, 1.5);
    assert.equal(person.fatiguePoint, 15);
    assert.equal(person.status, "Müsait");
    assert.equal(person.risk, "Düşük");
    assert.ok(person.lastDecayTime);
  }
});

test("Flight operations reduce fatigue by five points per full hour", async () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);
  const personId = `decay-${suffix}`;

  const now = new Date();
  const lastDecayTime = new Date(
    now.getTime() - 3 * 60 * 60 * 1000 - 30 * 60 * 1000,
  );

  await prisma.personnel.create({
    data: {
      id: personId,
      name: "Fatigue Decay Test",
      role: "Pilot",
      status: "Yorgun",
      risk: "Yüksek",
      fatiguePoint: 35,
      dailyFlightHours: 2,
      lastDecayTime,
    },
  });

  createdPersonnelIds.push(personId);

  const result = await runFlightOperations(now, {
    personnelIds: [personId],
    flightIds: [],
  });

  const person = await prisma.personnel.findUniqueOrThrow({
    where: { id: personId },
  });

  assert.equal(result.decayedPersonnel, 1);
  assert.equal(person.fatiguePoint, 20);
  assert.equal(person.status, "Müsait");
  assert.equal(person.risk, "Düşük");

  assert.equal(
    person.lastDecayTime?.getTime(),
    lastDecayTime.getTime() + 3 * 60 * 60 * 1000,
  );
});

test("Flight operations automatically arrive flights after configured route duration", async () => {  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);

  const autoPilotId = `auto-p-${suffix}`;
  const autoCrewIds = [`auto-c1-${suffix}`, `auto-c2-${suffix}`];

  const origin = await prisma.airport.findUniqueOrThrow({
    where: { id: originAirportId },
    select: { code: true },
  });

  await prisma.personnel.createMany({
    data: [
      {
        id: autoPilotId,
        name: "Auto Arrival Pilot",
        role: "Pilot",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: autoCrewIds[0],
        name: "Auto Arrival Crew One",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
      {
        id: autoCrewIds[1],
        name: "Auto Arrival Crew Two",
        role: "Kabin Memuru",
        status: "AVAILABLE",
        currentAirportId: originAirportId,
        currentLocation: origin.code,
      },
    ],
  });

  createdPersonnelIds.push(autoPilotId, ...autoCrewIds);

  const departureDate = dateInDays(5);

  const createResponse = await request("/flights", {
    role: "SYSTEM_ADMIN",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: "0097",
      departureDate,
      departureTime: "12:00",
      gate: "X-97",
      pilotId: autoPilotId,
      crewIds: autoCrewIds,
    }),
  });

  assert.equal(createResponse.status, 201);

  const created = await createResponse.json() as {
    flight: { id: string };
  };

  createdFlightIds.push(created.flight.id);

const autoAircraft = await prisma.aircraft.create({
  data: {
    registration: `AUTO${suffix.toUpperCase()}`,
    manufacturer: "Test Manufacturer",
    model: "Test Aircraft",
    currentAirportId: originAirportId,
  },
});

createdAircraftIds.push(autoAircraft.id);

await prisma.flightAircraft.create({
  data: {
    flightId: created.flight.id,
    aircraftId: autoAircraft.id,
  },
});

const operationScope = {
  personnelIds: [autoPilotId, ...autoCrewIds],
  flightIds: [created.flight.id],
};

// 46 minutes before departure: the flight must remain scheduled.
await runFlightOperations(
  new Date(`${departureDate}T11:14:00.000Z`),
  operationScope,
  {
    today: departureDate,
    currentMinutes: 11 * 60 + 14,
  },
);

let automatedFlight = await prisma.flight.findUniqueOrThrow({
  where: { id: created.flight.id },
});

assert.equal(automatedFlight.status, "SCHEDULED");
assert.equal(automatedFlight.actualDepartureAt, null);

// Exactly 45 minutes before departure: boarding must begin.
await runFlightOperations(
  new Date(`${departureDate}T11:15:00.000Z`),
  operationScope,
  {
    today: departureDate,
    currentMinutes: 11 * 60 + 15,
  },
);

automatedFlight = await prisma.flight.findUniqueOrThrow({
  where: { id: created.flight.id },
});

assert.equal(automatedFlight.status, "BOARDING");
assert.equal(automatedFlight.actualDepartureAt, null);

// One minute before departure: the flight must still be boarding.
await runFlightOperations(
  new Date(`${departureDate}T11:59:00.000Z`),
  operationScope,
  {
    today: departureDate,
    currentMinutes: 11 * 60 + 59,
  },
);

automatedFlight = await prisma.flight.findUniqueOrThrow({
  where: { id: created.flight.id },
});

assert.equal(automatedFlight.status, "BOARDING");

// At scheduled departure time: the flight must depart automatically.
await runFlightOperations(
  new Date(`${departureDate}T12:00:00.000Z`),
  operationScope,
  {
    today: departureDate,
    currentMinutes: 12 * 60,
  },
);

automatedFlight = await prisma.flight.findUniqueOrThrow({
  where: { id: created.flight.id },
});

assert.equal(automatedFlight.status, "DEPARTED");
assert.ok(automatedFlight.actualDepartureAt instanceof Date);

// Route duration + 60-minute buffer = 150 minutes.
// At 149 minutes (14:29 Istanbul time), the flight must not arrive.
const earlyResult = await runFlightOperations(
  new Date(`${departureDate}T11:29:00.000Z`),
  operationScope,
  {
    today: departureDate,
    currentMinutes: 14 * 60 + 29,
  },
);

assert.equal(earlyResult.automaticallyArrivedFlights, 0);

// At 151 minutes (14:31 Istanbul time), the flight must arrive.
const result = await runFlightOperations(
  new Date(`${departureDate}T11:31:00.000Z`),
  operationScope,
  {
    today: departureDate,
    currentMinutes: 14 * 60 + 31,
  },
);

assert.equal(result.automaticallyArrivedFlights, 1);

assert.equal(result.automaticallyArrivedFlights, 1);

  const flight = await prisma.flight.findUniqueOrThrow({
    where: { id: created.flight.id },
  });

  assert.equal(flight.status, "ARRIVED");

  const personnel = await prisma.personnel.findMany({
    where: {
      id: { in: [autoPilotId, ...autoCrewIds] },
    },
  });

  assert.equal(personnel.length, 3);

  for (const person of personnel) {
    assert.equal(person.currentAirportId, destinationAirportId);
    assert.equal(person.currentLocation, `D${airlineCode.slice(1)}`);
    assert.equal(person.fatiguePoint, 15);
    assert.equal(person.dailyFlightHours, 1.5);
  }
const updatedAircraft = await prisma.aircraft.findUniqueOrThrow({
  where: {
    id: autoAircraft.id,
  },
});

assert.equal(
  updatedAircraft.currentAirportId,
  destinationAirportId,
);
});

test("STAFF can assign an aircraft and create flight seat inventory", async () => {
  const suffix = randomUUID()
    .replace(/-/g, "")
    .slice(0, 12)
    .toUpperCase();

  const aircraft = await prisma.aircraft.create({
    data: {
      registration: `AT${suffix}`,
      manufacturer: "Test Manufacturer",
      model: "Test Aircraft",
      currentAirportId: originAirportId,
    },
  });

  createdAircraftIds.push(aircraft.id);

  await prisma.aircraftSeat.createMany({
    data: [
      {
        aircraftId: aircraft.id,
        seatNumber: "1A",
        rowNumber: 1,
        columnLetter: "A",
        cabinClass: "ECONOMY",
      },
      {
        aircraftId: aircraft.id,
        seatNumber: "1B",
        rowNumber: 1,
        columnLetter: "B",
        cabinClass: "ECONOMY",
      },
    ],
  });

  const flightId = `ASG${suffix}`;

  await prisma.flight.create({
    data: {
      id: flightId,
      flightNo: `TEST-${suffix}`,
      route: `O${airlineCode.slice(1)} > D${airlineCode.slice(1)}`,
      departureDate: new Date(`${dateInDays(8)}T00:00:00.000Z`),
      departureTime: "10:00",
      originAirportId,
      destinationAirportId,
      status: "SCHEDULED",
    },
  });

  createdFlightIds.push(flightId);

  const path = `/flights/${flightId}/aircraft`;

  // PASSENGER must not be allowed to assign aircraft.
  const passengerResponse = await request(path, {
    role: "PASSENGER",
    method: "POST",
    origin: trustedOrigin,
    body: {
      aircraftId: aircraft.id,
    },
  });

  assert.equal(passengerResponse.status, 403);

  // Requests without a trusted Origin must be rejected.
  const originResponse = await request(path, {
    role: "STAFF",
    method: "POST",
    body: {
      aircraftId: aircraft.id,
    },
  });

  assert.equal(originResponse.status, 403);
  assert.equal(
    await readError(originResponse),
    "UNTRUSTED_ORIGIN",
  );

  // STAFF can assign an aircraft.
  const response = await request(path, {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: {
      aircraftId: aircraft.id,
    },
  });

  assert.equal(response.status, 201);

  const result = await response.json() as {
    assignment: {
      flightId: string;
      aircraftId: string;
      registration: string;
      seatCount: number;
    };
  };

  assert.equal(result.assignment.flightId, flightId);
  assert.equal(result.assignment.aircraftId, aircraft.id);
  assert.equal(result.assignment.registration, aircraft.registration);
  assert.equal(result.assignment.seatCount, 2);

  // Verify the aircraft assignment in the database.
  const assignment = await prisma.flightAircraft.findUnique({
    where: {
      flightId,
    },
  });

  assert.equal(assignment?.aircraftId, aircraft.id);

  // Verify that both physical seats were copied to flight inventory.
  const flightSeats = await prisma.flightSeat.findMany({
    where: {
      flightId,
    },
    include: {
      aircraftSeat: {
        select: {
          seatNumber: true,
        },
      },
    },
    orderBy: {
      aircraftSeat: {
        seatNumber: "asc",
      },
    },
  });

  assert.equal(flightSeats.length, 2);

  assert.deepEqual(
    flightSeats.map((seat) => seat.aircraftSeat.seatNumber),
    ["1A", "1B"],
  );

  // The same flight cannot receive another aircraft.
  const duplicateResponse = await request(path, {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: {
      aircraftId: aircraft.id,
    },
  });

  assert.equal(duplicateResponse.status, 409);
  assert.equal(
    await readError(duplicateResponse),
    "AIRCRAFT_ALREADY_ASSIGNED",
  );
});

test("Flight updates are rejected when they create an aircraft schedule conflict", async () => {
  const suffix = randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase();

      const uniqueFlightNumber = String(
    1000 + (Number.parseInt(suffix.slice(0, 4), 16) % 9000),
  );
  const testDate = dateInDays(20);
  const reverseRouteId = `RR-${suffix}`;

  // Configure the reverse route for the second flight.
  await prisma.routeDuration.create({
    data: {
      id: reverseRouteId,
      originAirportId: destinationAirportId,
      destinationAirportId: originAirportId,
      durationMinutes: 90,
    },
  });

  createdRouteDurationIds.push(reverseRouteId);

  // Create the first flight through the existing API.
  const firstResponse = await request("/flights", {
    role: "STAFF",
    method: "POST",
    origin: trustedOrigin,
    body: makeFlightInput({
      flightNumber: uniqueFlightNumber,
      departureDate: testDate,
      departureTime: "09:00",
      gate: "Y-71",
    }),
  });

  assert.equal(
  firstResponse.status,
  201,
  await firstResponse.clone().text(),
);

  const firstResult = await firstResponse.json() as {
    flight: {
      id: string;
    };
  };

  const firstFlightId = firstResult.flight.id;
  createdFlightIds.push(firstFlightId);

  // Create the return flight directly in the test database.
  const secondFlightId = `AIR${suffix}`;

  await prisma.flight.create({
    data: {
      id: secondFlightId,
      flightNo: `TST-${suffix}`,
      route: `D${airlineCode.slice(1)} > O${airlineCode.slice(1)}`,
      departureDate: new Date(`${testDate}T00:00:00.000Z`),
      departureTime: "11:30",
      originAirportId: destinationAirportId,
      destinationAirportId: originAirportId,
      status: "SCHEDULED",
    },
  });

  createdFlightIds.push(secondFlightId);

  // Create an aircraft based at the first flight's origin.
  const aircraft = await prisma.aircraft.create({
    data: {
      registration: `UPD${suffix}`,
      manufacturer: "Test Manufacturer",
      model: "Schedule Test Aircraft",
      currentAirportId: originAirportId,
    },
  });

  createdAircraftIds.push(aircraft.id);

  // Assign the same aircraft to both flights.
  await prisma.flightAircraft.createMany({
    data: [
      {
        flightId: firstFlightId,
        aircraftId: aircraft.id,
      },
      {
        flightId: secondFlightId,
        aircraftId: aircraft.id,
      },
    ],
  });

  // Move the first flight to 10:00.
  // This would leave insufficient turnaround time
  // before the second flight at 11:30.
  const updateResponse = await request(
    `/flights/${encodeURIComponent(firstFlightId)}`,
    {
      role: "STAFF",
      method: "PUT",
      origin: trustedOrigin,
      body: makeFlightInput({
        flightNumber: uniqueFlightNumber,
        departureDate: testDate,
        departureTime: "10:00",
        gate: "Y-72",
      }),
    },
  );

  assert.equal(updateResponse.status, 409);

  assert.equal(
    await readError(updateResponse),
    "AIRCRAFT_SCHEDULE_CONFLICT",
  );

  // Verify that the failed update did not modify the original flight.
  const unchangedFlight = await prisma.flight.findUniqueOrThrow({
    where: {
      id: firstFlightId,
    },
  });

  assert.equal(unchangedFlight.departureTime, "09:00");
});


test("Flight fare management validates prices and protects active bookings", async () => {
  const suffix = randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase();

  const fareFlightId = `FARE${suffix}`;
  const fareDate = dateInDays(25);
  const farePath = `/flights/${fareFlightId}/fares`;

  await prisma.flight.create({
    data: {
      id: fareFlightId,
      flightNo: `FARE-${suffix}`,
      route: `O${airlineCode.slice(1)} > D${airlineCode.slice(1)}`,
      departureDate: new Date(`${fareDate}T00:00:00.000Z`),
      departureTime: "12:00",
      airlineId,
      originAirportId,
      destinationAirportId,
      gate: "FARE-01",
      status: "SCHEDULED",
    },
  });

  createdFlightIds.push(fareFlightId);

  // Unauthenticated access must be rejected.
  const unauthenticatedResponse = await request(farePath);

  assert.equal(unauthenticatedResponse.status, 401);

  // PASSENGER cannot manage fares.
  const passengerResponse = await request(farePath, {
    role: "PASSENGER",
    method: "PUT",
    origin: trustedOrigin,
    body: {
      currency: "TRY",
      fares: [],
    },
  });

  assert.equal(passengerResponse.status, 403);

  // Requests without a trusted Origin must be rejected.
  const originResponse = await request(farePath, {
    role: "STAFF",
    method: "PUT",
    body: {
      currency: "TRY",
      fares: [],
    },
  });

  assert.equal(originResponse.status, 403);
  assert.equal(await readError(originResponse), "UNTRUSTED_ORIGIN");

  // Invalid negative prices must be rejected.
  const invalidPriceResponse = await request(farePath, {
    role: "STAFF",
    method: "PUT",
    origin: trustedOrigin,
    body: {
      currency: "TRY",
      fares: [
        {
          cabinClass: "ECONOMY",
          adultPrice: -100,
          childPrice: 800,
          infantPrice: 200,
        },
      ],
    },
  });

  assert.equal(invalidPriceResponse.status, 400);
  assert.equal(
    await readError(invalidPriceResponse),
    "INVALID_FARE_AMOUNT",
  );

  // Duplicate cabin classes must be rejected.
  const duplicateCabinResponse = await request(farePath, {
    role: "STAFF",
    method: "PUT",
    origin: trustedOrigin,
    body: {
      currency: "TRY",
      fares: [
        {
          cabinClass: "ECONOMY",
          adultPrice: 1500,
          childPrice: 1200,
          infantPrice: 300,
        },
        {
          cabinClass: "ECONOMY",
          adultPrice: 1600,
          childPrice: 1300,
          infantPrice: 400,
        },
      ],
    },
  });

  assert.equal(duplicateCabinResponse.status, 400);
  assert.equal(
    await readError(duplicateCabinResponse),
    "DUPLICATE_CABIN_CLASS",
  );

  // STAFF can define fares for a future flight.
  const validFares = {
    currency: "TRY",
    fares: [
      {
        cabinClass: "ECONOMY",
        adultPrice: 1500,
        childPrice: 1200,
        infantPrice: 300,
      },
      {
        cabinClass: "BUSINESS",
        adultPrice: 4500,
        childPrice: 3800,
        infantPrice: 800,
      },
      {
        cabinClass: "FIRST",
        adultPrice: 8000,
        childPrice: 7000,
        infantPrice: 1200,
      },
    ],
  };

  const createFareResponse = await request(farePath, {
    role: "STAFF",
    method: "PUT",
    origin: trustedOrigin,
    body: validFares,
  });

  assert.equal(createFareResponse.status, 200);

  const createdFarePayload = await createFareResponse.json() as {
    flightId: string;
    fares: Array<{
      cabinClass: string;
      adultPrice: string | number;
      currency: string;
    }>;
  };

  assert.equal(createdFarePayload.flightId, fareFlightId);
  assert.equal(createdFarePayload.fares.length, 3);

  const economyFare = createdFarePayload.fares.find(
    (fare) => fare.cabinClass === "ECONOMY",
  );

  assert.ok(economyFare);
  assert.equal(String(economyFare.adultPrice), "1500");
  assert.equal(economyFare.currency, "TRY");

  // STAFF can retrieve the configured fares.
  const getFareResponse = await request(farePath, {
    role: "STAFF",
  });

  assert.equal(getFareResponse.status, 200);

  const retrievedFares = await getFareResponse.json() as {
    fares: Array<{ cabinClass: string }>;
  };

  assert.equal(retrievedFares.fares.length, 3);

  // Create a confirmed booking for this flight.
  const passengerUser = await prisma.user.findFirst({
    where: {
      id: {
        in: createdUserIds,
      },
      role: "PASSENGER",
    },
    select: {
      id: true,
      email: true,
    },
  });

  assert.ok(passengerUser);

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `BK${suffix}`,
      userId: passengerUser.id,
      status: "CONFIRMED",
      contactEmail: passengerUser.email,
      currency: "TRY",
      totalAmount: 1500,
      flights: {
        create: {
          flightId: fareFlightId,
          legType: "OUTBOUND",
          cabinClass: "ECONOMY",
          fareAmount: 1500,
        },
      },
    },
  });

  createdBookingIds.push(booking.id);

  // Confirmed bookings must protect their original fare.
  const blockedUpdateResponse = await request(farePath, {
    role: "STAFF",
    method: "PUT",
    origin: trustedOrigin,
    body: {
      currency: "TRY",
      fares: [
        {
          cabinClass: "ECONOMY",
          adultPrice: 2000,
          childPrice: 1700,
          infantPrice: 500,
        },
      ],
    },
  });

  assert.equal(blockedUpdateResponse.status, 409);
  assert.equal(
    await readError(blockedUpdateResponse),
    "FLIGHT_HAS_ACTIVE_BOOKINGS",
  );

  // Verify the original fare was not changed.
  const unchangedFare = await prisma.flightFare.findUniqueOrThrow({
    where: {
      flightId_cabinClass: {
        flightId: fareFlightId,
        cabinClass: "ECONOMY",
      },
    },
  });

  assert.equal(unchangedFare.adultPrice.toString(), "1500");
});
