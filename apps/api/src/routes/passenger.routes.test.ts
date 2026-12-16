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
const createdAircraftIds: string[] = [];
const createdBookingIds: string[] = [];
const testUserIds: Partial<Record<TestRole, string>> = {};

type TestRole = "SYSTEM_ADMIN" | "STAFF" | "PASSENGER";

const cookies: Partial<Record<TestRole, string>> = {};
const trustedOrigin = "http://localhost:5173";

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
  testUserIds[role] = user.id;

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

async function createBookableFlightInventory(
  flightId: string,
  currentAirportId: string,
  includeFares: boolean = true,
): Promise<void> {
  const suffix = randomUUID()
    .replace(/-/g, "")
    .slice(0, 12)
    .toUpperCase();

  const aircraft = await prisma.aircraft.create({
    data: {
      registration: `PT${suffix}`,
      manufacturer: "Test Manufacturer",
      model: "Passenger Test Aircraft",
      currentAirportId,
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
      {
        aircraftId: aircraft.id,
        seatNumber: "2A",
        rowNumber: 2,
        columnLetter: "A",
        cabinClass: "BUSINESS",
      },
      {
        aircraftId: aircraft.id,
        seatNumber: "3A",
        rowNumber: 3,
        columnLetter: "A",
        cabinClass: "FIRST",
      },
    ],
  });

  await prisma.flightAircraft.create({
    data: {
      flightId,
      aircraftId: aircraft.id,
    },
  });

  const aircraftSeats = await prisma.aircraftSeat.findMany({
    where: { aircraftId: aircraft.id },
    select: { id: true },
  });

  await prisma.flightSeat.createMany({
    data: aircraftSeats.map((seat) => ({
      flightId,
      aircraftSeatId: seat.id,
    })),
  });

  if (includeFares) {
    await prisma.flightFare.createMany({
      data: [
        {
          flightId,
          cabinClass: "ECONOMY",
          adultPrice: "1500.00",
          childPrice: "1100.00",
          infantPrice: "300.00",
          currency: "TRY",
        },
        {
          flightId,
          cabinClass: "BUSINESS",
          adultPrice: "3500.00",
          childPrice: "2800.00",
          infantPrice: "500.00",
          currency: "TRY",
        },
        {
          flightId,
          cabinClass: "FIRST",
          adultPrice: "7000.00",
          childPrice: "6000.00",
          infantPrice: "1000.00",
          currency: "TRY",
        },
      ],
    });
  }
}

async function request(
  path: string,
  role?: TestRole,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    origin?: string;
    body?: unknown;
    cookie?: string;
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};

  if (role) {
    const cookie = cookies[role];

    if (cookie) {
      headers.Cookie = cookie;
    }
  }

    if (options.cookie) {
    headers.Cookie = `${SESSION_COOKIE_NAME}=${options.cookie}`;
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
    body: options.body === undefined
      ? undefined
      : JSON.stringify(options.body),
  });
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

    await createTestFlight({
    id: `noair-${tag}`,
    flightNo: `T${tag}06`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate,
    departureTime: "19:00",
    status: "SCHEDULED",
  });

  await createTestFlight({
    id: `nofare-${tag}`,
    flightNo: `T${tag}07`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate,
    departureTime: "20:00",
    status: "SCHEDULED",
  });

    await createBookableFlightInventory(
    `out1-${tag}`,
    originAirportId,
  );

  await createBookableFlightInventory(
    `out2-${tag}`,
    originAirportId,
  );

  await createBookableFlightInventory(
    `ret1-${tag}`,
    destinationAirportId,
  );

    await createBookableFlightInventory(
    `nofare-${tag}`,
    originAirportId,
    false,
  );

  await createTestUser("SYSTEM_ADMIN");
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

    if (createdBookingIds.length > 0) {
    await prisma.booking.deleteMany({
      where: {
        id: { in: createdBookingIds },
      },
    });
  }

  if (createdFlightIds.length > 0) {
    await prisma.flight.deleteMany({
      where: { id: { in: createdFlightIds } },
    });
  }

  if (createdAircraftIds.length > 0) {
    await prisma.aircraft.deleteMany({
      where: {
        id: { in: createdAircraftIds },
      },
    });
  }

  if (createdFlightIds.length > 0) {
    await prisma.flight.deleteMany({
      where: { id: { in: createdFlightIds } },
    });
  }

    if (createdAircraftIds.length > 0) {
    await prisma.aircraft.deleteMany({
      where: {
        id: { in: createdAircraftIds },
      },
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

test("Unauthenticated users cannot access passenger bookings", async () => {
  const response = await request("/passenger/bookings");

  assert.equal(response.status, 401);
});

test("SYSTEM_ADMIN and STAFF cannot access passenger bookings", async () => {
  const adminResponse = await request(
    "/passenger/bookings",
    "SYSTEM_ADMIN",
  );

  const staffResponse = await request(
    "/passenger/bookings",
    "STAFF",
  );

  assert.equal(adminResponse.status, 403);
  assert.equal(staffResponse.status, 403);
});

test("PASSENGER can only retrieve their own bookings", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const otherUser = await prisma.user.create({
    data: {
      email: `other-passenger-${tag}@example.test`,
      passwordHash: "integration-test-unused",
      role: "PASSENGER",
    },
  });

  createdUserIds.push(otherUser.id);

  const ownBooking = await prisma.booking.create({
    data: {
      bookingReference: `OWN${tag}`,
      userId: passengerUserId,
      status: "CONFIRMED",
      contactEmail: "my-booking@example.test",
      currency: "TRY",
      totalAmount: "2500.00",
    },
  });

  createdBookingIds.push(ownBooking.id);

  const otherBooking = await prisma.booking.create({
    data: {
      bookingReference: `OTHER${tag}`,
      userId: otherUser.id,
      status: "CONFIRMED",
      contactEmail: "other-booking@example.test",
      currency: "TRY",
      totalAmount: "3000.00",
    },
  });

  createdBookingIds.push(otherBooking.id);

  const response = await request(
    "/passenger/bookings",
    "PASSENGER",
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    bookings: Array<{
      id: string;
      bookingReference: string;
      status: string;
      passengers: unknown[];
      flights: unknown[];
      payments: unknown[];
    }>;
  };

  const ownResult = payload.bookings.find(
    (booking) => booking.id === ownBooking.id,
  );

  const otherResult = payload.bookings.find(
    (booking) => booking.id === otherBooking.id,
  );

  assert.ok(ownResult);
  assert.equal(ownResult.bookingReference, ownBooking.bookingReference);
  assert.equal(ownResult.status, "CONFIRMED");

  assert.equal(otherResult, undefined);

  assert.ok(Array.isArray(ownResult.passengers));
  assert.ok(Array.isArray(ownResult.flights));
  assert.ok(Array.isArray(ownResult.payments));
});

test("Unauthenticated users cannot access passenger options", async () => {
  const response = await request("/passenger/options");

  assert.equal(response.status, 401);
});

test("SYSTEM_ADMIN cannot access passenger routes", async () => {
  const response = await request("/passenger/options", "SYSTEM_ADMIN");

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
  assert.ok(!flightNumbers.includes(`T${tag}06`));
  assert.ok(!flightNumbers.includes(`T${tag}07`));

  const flight = payload.outboundFlights[0]!;

  assert.equal(flight.durationMinutes, 90);

    assert.ok(Array.isArray(flight.fares));

  const fares = flight.fares as Array<Record<string, unknown>>;

  assert.equal(fares.length, 3);

  const economyFare = fares.find(
    (fare) => fare.cabinClass === "ECONOMY",
  );

  const businessFare = fares.find(
    (fare) => fare.cabinClass === "BUSINESS",
  );

  const firstFare = fares.find(
    (fare) => fare.cabinClass === "FIRST",
  );

  assert.ok(economyFare);
  assert.ok(businessFare);
  assert.ok(firstFare);

  assert.equal(Number(economyFare.adultPrice), 1500);
  assert.equal(economyFare.currency, "TRY");
  assert.equal(economyFare.availableSeats, 2);

  assert.equal(Number(businessFare.adultPrice), 3500);
  assert.equal(businessFare.availableSeats, 1);

  assert.equal(Number(firstFare.adultPrice), 7000);
  assert.equal(firstFare.availableSeats, 1);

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

test("Passenger search reports confirmed seats as unavailable", async () => {
  const passengerUserId = testUserIds.PASSENGER;

  assert.ok(passengerUserId);

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `P${tag}CONF`,
      userId: passengerUserId,
      status: "CONFIRMED",
      contactEmail: `passenger-${tag}@example.test`,
      currency: "TRY",
      totalAmount: "1500.00",
      confirmedAt: new Date(),
      passengers: {
        create: {
          type: "ADULT",
          firstName: "Test",
          lastName: "Passenger",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        },
      },
    },
    include: {
      passengers: true,
    },
  });

  createdBookingIds.push(booking.id);

  const bookingFlight = await prisma.bookingFlight.create({
    data: {
      bookingId: booking.id,
      flightId: `out1-${tag}`,
      legType: "OUTBOUND",
      cabinClass: "ECONOMY",
      fareAmount: "1500.00",
    },
  });

  const flightSeats = await prisma.flightSeat.findMany({
    where: {
      flightId: `out1-${tag}`,
    },
    select: {
      id: true,
      aircraftSeat: {
        select: {
          seatNumber: true,
          cabinClass: true,
        },
      },
    },
  });

  const economySeat = flightSeats.find(
    (seat) => seat.aircraftSeat.seatNumber === "1A",
  );

  assert.ok(economySeat);

  await prisma.bookingSeat.create({
    data: {
      bookingFlightId: bookingFlight.id,
      bookingPassengerId: booking.passengers[0]!.id,
      flightSeatId: economySeat.id,
      status: "CONFIRMED",
    },
  });

  const response = await request(searchPath(), "PASSENGER");

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    outboundFlights: Array<{
      id: string;
      fares: Array<{
        cabinClass: string;
        availableSeats: number;
      }>;
    }>;
  };

  const flight = payload.outboundFlights.find(
    (item) => item.id === `out1-${tag}`,
  );

  assert.ok(flight);

  const economyFare = flight.fares.find(
    (fare) => fare.cabinClass === "ECONOMY",
  );

  assert.ok(economyFare);
  assert.equal(economyFare.availableSeats, 1);
});

test("PASSENGER can retrieve the flight seat map", async () => {
  const response = await request(
    `/passenger/flights/out1-${tag}/seats`,
    "PASSENGER",
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    flightId: string;
    seats: Array<{
      flightSeatId: string;
      seatNumber: string;
      rowNumber: number;
      columnLetter: string;
      cabinClass: string;
      isExitRow: boolean;
      isExtraLegroom: boolean;
      status: string;
    }>;
    summary: {
      totalSeats: number;
      availableSeats: number;
      heldSeats: number;
      confirmedSeats: number;
    };
  };

  assert.equal(payload.flightId, `out1-${tag}`);
  assert.equal(payload.seats.length, 4);

  const confirmedSeat = payload.seats.find(
    (seat) => seat.seatNumber === "1A",
  );

  const availableSeat = payload.seats.find(
    (seat) => seat.seatNumber === "1B",
  );

  assert.ok(confirmedSeat);
  assert.ok(availableSeat);

  assert.equal(confirmedSeat.status, "CONFIRMED");
  assert.equal(availableSeat.status, "AVAILABLE");

  assert.equal(payload.summary.totalSeats, 4);
  assert.equal(payload.summary.availableSeats, 3);
  assert.equal(payload.summary.heldSeats, 0);
  assert.equal(payload.summary.confirmedSeats, 1);
});

test("Passenger seat map rejects unauthenticated and unknown-flight requests", async () => {
  const unauthenticatedResponse = await request(
    `/passenger/flights/out1-${tag}/seats`,
  );

  assert.equal(unauthenticatedResponse.status, 401);

  const unknownFlightResponse = await request(
    "/passenger/flights/unknown-flight/seats",
    "PASSENGER",
  );

  assert.equal(unknownFlightResponse.status, 404);
  assert.equal(
    await readError(unknownFlightResponse),
    "FLIGHT_NOT_FOUND",
  );
});

test("Passenger seat map rejects flights without bookable inventory", async () => {
  const noAircraftResponse = await request(
    `/passenger/flights/noair-${tag}/seats`,
    "PASSENGER",
  );

  assert.equal(noAircraftResponse.status, 409);
  assert.equal(
    await readError(noAircraftResponse),
    "FLIGHT_NOT_BOOKABLE",
  );

  const noFareResponse = await request(
    `/passenger/flights/nofare-${tag}/seats`,
    "PASSENGER",
  );

  assert.equal(noFareResponse.status, 409);
  assert.equal(
    await readError(noFareResponse),
    "FLIGHT_NOT_BOOKABLE",
  );
});

test("PASSENGER can hold an available seat for 15 minutes", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const flightId = `out1-${tag}`;

  // Seat 1A is already confirmed by an earlier test.
  const flightSeats = await prisma.flightSeat.findMany({
    where: { flightId },
    select: {
      id: true,
      aircraftSeat: {
        select: {
          seatNumber: true,
        },
      },
    },
  });

  const selectedSeat = flightSeats.find(
    (seat) => seat.aircraftSeat.seatNumber === "1B",
  );

  assert.ok(selectedSeat);

  const response = await request(
    "/passenger/bookings/hold",
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        contactEmail: "passenger@example.test",
        contactPhone: null,
        passengers: [
          {
            type: "ADULT",
            firstName: "Test",
            lastName: "Passenger",
            dateOfBirth: "1990-01-01",
          },
        ],
        flights: [
          {
            flightId,
            legType: "OUTBOUND",
            cabinClass: "ECONOMY",
            seats: [
              {
                passengerIndex: 0,
                flightSeatId: selectedSeat.id,
              },
            ],
          },
        ],
      },
    },
  );

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    booking: {
      id: string;
      bookingReference: string;
      status: string;
      totalAmount: string;
      currency: string;
      expiresAt: string;
      passengers: Array<{ id: string }>;
      flights: Array<{
        flightId: string;
        seats: Array<{
          passengerIndex: number;
          flightSeatId: string;
        }>;
      }>;
    };
  };

  const booking = payload.booking;

  assert.ok(booking.id);
  createdBookingIds.push(booking.id);

  assert.equal(booking.status, "PENDING");
  assert.equal(booking.currency, "TRY");
  assert.equal(Number(booking.totalAmount), 1500);
  assert.equal(booking.passengers.length, 1);
  assert.equal(booking.flights.length, 1);
  assert.equal(booking.flights[0]!.flightId, flightId);
  assert.equal(
    booking.flights[0]!.seats[0]!.flightSeatId,
    selectedSeat.id,
  );

  const remainingMs =
    new Date(booking.expiresAt).getTime() - Date.now();

  assert.ok(remainingMs <= 15 * 60 * 1000);
  assert.ok(remainingMs > 14 * 60 * 1000);

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: { userId: true },
  });

  assert.ok(savedBooking);
  assert.equal(savedBooking.userId, passengerUserId);

  const savedSeat = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId: booking.id,
      },
      flightSeatId: selectedSeat.id,
    },
    select: {
      status: true,
      holdExpiresAt: true,
    },
  });

  assert.ok(savedSeat);
  assert.equal(savedSeat.status, "HELD");
  assert.ok(savedSeat.holdExpiresAt);
});

test("PASSENGER cannot hold a seat that is already held", async () => {
  const flightId = `out1-${tag}`;

  const selectedSeat = await prisma.flightSeat.findFirst({
    where: {
      flightId,
      aircraftSeat: {
        seatNumber: "1B",
      },
    },
    select: {
      id: true,
    },
  });

  assert.ok(selectedSeat);

  const response = await request(
    "/passenger/bookings/hold",
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        contactEmail: "another-passenger@example.test",
        contactPhone: null,
        passengers: [
          {
            type: "ADULT",
            firstName: "Another",
            lastName: "Passenger",
            dateOfBirth: "1990-01-01",
          },
        ],
        flights: [
          {
            flightId,
            legType: "OUTBOUND",
            cabinClass: "ECONOMY",
            seats: [
              {
                passengerIndex: 0,
                flightSeatId: selectedSeat.id,
              },
            ],
          },
        ],
      },
    },
  );

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "SEAT_UNAVAILABLE");
});

test("Expired holds are released and seats can be held again", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const flightId = `out1-${tag}`;

  // Find the booking created by the first successful hold test.
  const previousBooking = await prisma.booking.findFirst({
    where: {
      userId: passengerUserId,
      contactEmail: "passenger@example.test",
      status: "PENDING",
    },
    select: {
      id: true,
      flights: {
        select: {
          seats: {
            select: {
              id: true,
              flightSeatId: true,
            },
          },
        },
      },
    },
  });

  assert.ok(previousBooking);

  const previousHold = previousBooking.flights
    .flatMap((flight) => flight.seats)[0];

  assert.ok(previousHold);

  // Simulate the 15-minute hold expiration.
  const expiredAt = new Date(Date.now() - 60_000);

  await prisma.booking.update({
    where: { id: previousBooking.id },
    data: { expiresAt: expiredAt },
  });

  await prisma.bookingSeat.update({
    where: { id: previousHold.id },
    data: { holdExpiresAt: expiredAt },
  });

  const response = await request(
    "/passenger/bookings/hold",
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        contactEmail: "replacement-passenger@example.test",
        contactPhone: null,
        passengers: [
          {
            type: "ADULT",
            firstName: "Replacement",
            lastName: "Passenger",
            dateOfBirth: "1990-01-01",
          },
        ],
        flights: [
          {
            flightId,
            legType: "OUTBOUND",
            cabinClass: "ECONOMY",
            seats: [
              {
                passengerIndex: 0,
                flightSeatId: previousHold.flightSeatId,
              },
            ],
          },
        ],
      },
    },
  );

  assert.equal(response.status, 201);

  const payload = await response.json() as {
    booking: {
      id: string;
      status: string;
    };
  };

  createdBookingIds.push(payload.booking.id);

  assert.equal(payload.booking.status, "PENDING");

  const expiredBooking = await prisma.booking.findUnique({
    where: { id: previousBooking.id },
    select: { status: true },
  });

  assert.equal(expiredBooking?.status, "EXPIRED");

  const releasedSeat = await prisma.bookingSeat.findUnique({
    where: { id: previousHold.id },
    select: { status: true },
  });

  assert.equal(releasedSeat?.status, "RELEASED");

  const newHold = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId: payload.booking.id,
      },
      flightSeatId: previousHold.flightSeatId,
    },
    select: {
      status: true,
      holdExpiresAt: true,
    },
  });

  assert.ok(newHold);
  assert.equal(newHold.status, "HELD");
  assert.ok(newHold.holdExpiresAt);
});

test("PASSENGER can complete a simulated successful payment", async () => {
  const flightId = `out2-${tag}`;

  const selectedSeat = await prisma.flightSeat.findFirst({
    where: {
      flightId,
      aircraftSeat: {
        seatNumber: "1A",
      },
    },
    select: {
      id: true,
    },
  });

  assert.ok(selectedSeat);

  // First create a pending booking and hold the seat.
  const holdResponse = await request(
    "/passenger/bookings/hold",
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        contactEmail: "successful-payment@example.test",
        contactPhone: null,
        passengers: [
          {
            type: "ADULT",
            firstName: "Payment",
            lastName: "Success",
            dateOfBirth: "1990-01-01",
          },
        ],
        flights: [
          {
            flightId,
            legType: "OUTBOUND",
            cabinClass: "ECONOMY",
            seats: [
              {
                passengerIndex: 0,
                flightSeatId: selectedSeat.id,
              },
            ],
          },
        ],
      },
    },
  );

  assert.equal(holdResponse.status, 201);

  const holdPayload = await holdResponse.json() as {
    booking: {
      id: string;
      status: string;
    };
  };

  const bookingId = holdPayload.booking.id;
  createdBookingIds.push(bookingId);

  assert.equal(holdPayload.booking.status, "PENDING");

  // Simulate a successful payment.
  const paymentResponse = await request(
    `/passenger/bookings/${bookingId}/pay`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        result: "SUCCESS",
      },
    },
  );

  assert.equal(paymentResponse.status, 200);

  const paymentPayload = await paymentResponse.json() as {
    simulation: boolean;
    bookingId: string;
    bookingStatus: string;
    payment: {
      status: string;
      amount: string;
      currency: string;
      method: string;
      transactionReference: string;
    };
  };

  assert.equal(paymentPayload.simulation, true);
  assert.equal(paymentPayload.bookingId, bookingId);
  assert.equal(paymentPayload.bookingStatus, "CONFIRMED");
  assert.equal(paymentPayload.payment.status, "SUCCEEDED");
  assert.equal(Number(paymentPayload.payment.amount), 1500);
  assert.equal(paymentPayload.payment.currency, "TRY");
  assert.equal(paymentPayload.payment.method, "SIMULATED");
  assert.ok(paymentPayload.payment.transactionReference);

  // Verify the persisted booking.
  const savedBooking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      confirmedAt: true,
      expiresAt: true,
    },
  });

  assert.ok(savedBooking);
  assert.equal(savedBooking.status, "CONFIRMED");
  assert.ok(savedBooking.confirmedAt);
  assert.equal(savedBooking.expiresAt, null);

  // Verify the payment record.
  const savedPayment = await prisma.payment.findFirst({
    where: { bookingId },
    select: {
      status: true,
      method: true,
      transactionReference: true,
    },
  });

  assert.ok(savedPayment);
  assert.equal(savedPayment.status, "SUCCEEDED");
  assert.equal(savedPayment.method, "SIMULATED");

  // Verify the seat is confirmed and its temporary hold is removed.
  const savedSeat = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId,
      },
      flightSeatId: selectedSeat.id,
    },
    select: {
      status: true,
      holdExpiresAt: true,
    },
  });

  assert.ok(savedSeat);
  assert.equal(savedSeat.status, "CONFIRMED");
  assert.equal(savedSeat.holdExpiresAt, null);
});

test("PASSENGER simulated failed payment cancels booking and releases seats", async () => {
  const flightId = `ret1-${tag}`;

  const selectedSeat = await prisma.flightSeat.findFirst({
    where: {
      flightId,
      aircraftSeat: {
        seatNumber: "1A",
      },
    },
    select: {
      id: true,
    },
  });

  assert.ok(selectedSeat);

  const holdResponse = await request(
    "/passenger/bookings/hold",
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        contactEmail: "failed-payment@example.test",
        contactPhone: null,
        passengers: [
          {
            type: "ADULT",
            firstName: "Payment",
            lastName: "Failure",
            dateOfBirth: "1990-01-01",
          },
        ],
        flights: [
          {
            flightId,
            legType: "OUTBOUND",
            cabinClass: "ECONOMY",
            seats: [
              {
                passengerIndex: 0,
                flightSeatId: selectedSeat.id,
              },
            ],
          },
        ],
      },
    },
  );

  assert.equal(holdResponse.status, 201);

  const holdPayload = await holdResponse.json() as {
    booking: {
      id: string;
      status: string;
    };
  };

  const bookingId = holdPayload.booking.id;
  createdBookingIds.push(bookingId);

  assert.equal(holdPayload.booking.status, "PENDING");

  const paymentResponse = await request(
    `/passenger/bookings/${bookingId}/pay`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        result: "FAILURE",
      },
    },
  );

  assert.equal(paymentResponse.status, 200);

  const paymentPayload = await paymentResponse.json() as {
    bookingStatus: string;
    payment: {
      status: string;
      method: string;
      failureReason?: string | null;
    };
  };

  assert.equal(paymentPayload.bookingStatus, "CANCELLED");
  assert.equal(paymentPayload.payment.status, "FAILED");
  assert.equal(paymentPayload.payment.method, "SIMULATED");

  const savedBooking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      cancelledAt: true,
    },
  });

  assert.ok(savedBooking);
  assert.equal(savedBooking.status, "CANCELLED");
  assert.ok(savedBooking.cancelledAt);

  const savedPayment = await prisma.payment.findFirst({
    where: { bookingId },
    select: {
      status: true,
      failureReason: true,
    },
  });

  assert.ok(savedPayment);
  assert.equal(savedPayment.status, "FAILED");
  assert.equal(
    savedPayment.failureReason,
    "SIMULATED_PAYMENT_FAILURE",
  );

  const savedSeat = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId,
      },
      flightSeatId: selectedSeat.id,
    },
    select: {
      status: true,
    },
  });

  assert.ok(savedSeat);
  assert.equal(savedSeat.status, "RELEASED");
});

test("PASSENGER cannot pay for another user's booking", async () => {
  const ownerUserId = testUserIds.PASSENGER;
  assert.ok(ownerUserId);

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `LIST${tag}`,
      userId: ownerUserId,
      status: "PENDING",
      contactEmail: "booking-owner@example.test",
      currency: "TRY",
      totalAmount: "1500.00",
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  createdBookingIds.push(booking.id);

  const anotherUser = await prisma.user.create({
    data: {
      email: `another-${randomUUID()}@example.test`,
      passwordHash: "integration-test-unused",
      role: "PASSENGER",
    },
  });

  createdUserIds.push(anotherUser.id);

  const anotherSession = await createSession(anotherUser.id);

  const response = await request(
    `/passenger/bookings/${booking.id}/pay`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      cookie: anotherSession.token,
      body: {
        result: "SUCCESS",
      },
    },
  );

  assert.equal(response.status, 404);
  assert.equal(await readError(response), "BOOKING_NOT_FOUND");

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: { status: true },
  });

  assert.equal(savedBooking?.status, "PENDING");

  const paymentCount = await prisma.payment.count({
    where: { bookingId: booking.id },
  });

  assert.equal(paymentCount, 0);
});

test("Payment endpoint rejects requests without a trusted Origin", async () => {
  const response = await request(
    `/passenger/bookings/${randomUUID()}/pay`,
    "PASSENGER",
    {
      method: "POST",
      body: {
        result: "SUCCESS",
      },
    },
  );

  assert.equal(response.status, 403);
  assert.equal(await readError(response), "UNTRUSTED_ORIGIN");
});

test("Payment endpoint rejects invalid simulation results", async () => {
  const response = await request(
    `/passenger/bookings/${randomUUID()}/pay`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        result: "APPROVED",
      },
    },
  );

  assert.equal(response.status, 400);
  assert.equal(await readError(response), "INVALID_PAYMENT_RESULT");
});

test("Expired bookings cannot be paid and their seats are released", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const flightId = `out2-${tag}`;

  const selectedSeat = await prisma.flightSeat.findFirst({
    where: {
      flightId,
      aircraftSeat: {
        seatNumber: "1B",
      },
    },
    select: {
      id: true,
    },
  });

  assert.ok(selectedSeat);

  const expiredAt = new Date(Date.now() - 60_000);

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `EXP${tag}`,
      userId: passengerUserId,
      status: "PENDING",
      contactEmail: "expired-payment@example.test",
      currency: "TRY",
      totalAmount: "1500.00",
      expiresAt: expiredAt,
      passengers: {
        create: {
          type: "ADULT",
          firstName: "Expired",
          lastName: "Passenger",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        },
      },
      flights: {
        create: {
          flightId,
          legType: "OUTBOUND",
          cabinClass: "ECONOMY",
          fareAmount: "1500.00",
        },
      },
    },
    include: {
      passengers: true,
      flights: true,
    },
  });

  createdBookingIds.push(booking.id);

  await prisma.bookingSeat.create({
    data: {
      bookingFlightId: booking.flights[0]!.id,
      bookingPassengerId: booking.passengers[0]!.id,
      flightSeatId: selectedSeat.id,
      status: "HELD",
      holdExpiresAt: expiredAt,
    },
  });

  const response = await request(
    `/passenger/bookings/${booking.id}/pay`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      body: {
        result: "SUCCESS",
      },
    },
  );

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "BOOKING_EXPIRED");

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: { status: true },
  });

  assert.equal(savedBooking?.status, "EXPIRED");

  const savedSeat = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId: booking.id,
      },
      flightSeatId: selectedSeat.id,
    },
    select: {
      status: true,
    },
  });

  assert.equal(savedSeat?.status, "RELEASED");

  const paymentCount = await prisma.payment.count({
    where: { bookingId: booking.id },
  });

  assert.equal(paymentCount, 0);
});

test("PASSENGER can cancel a pending booking and release its held seats", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const flightId = `out2-${tag}`;
  const selectedSeat = await prisma.flightSeat.findFirst({
    where: {
      flightId,
      aircraftSeat: {
        seatNumber: "3A",
      },
    },
    select: {
      id: true,
    },
  });

  assert.ok(selectedSeat);

  const holdExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `CANP${tag}`,
      userId: passengerUserId,
      status: "PENDING",
      contactEmail: "pending-cancel@example.test",
      currency: "TRY",
      totalAmount: "7000.00",
      expiresAt: holdExpiresAt,
      passengers: {
        create: {
          type: "ADULT",
          firstName: "Pending",
          lastName: "Cancellation",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        },
      },
      flights: {
        create: {
          flightId,
          legType: "OUTBOUND",
          cabinClass: "FIRST",
          fareAmount: "7000.00",
        },
      },
    },
    include: {
      passengers: true,
      flights: true,
    },
  });

  createdBookingIds.push(booking.id);

  await prisma.bookingSeat.create({
    data: {
      bookingFlightId: booking.flights[0]!.id,
      bookingPassengerId: booking.passengers[0]!.id,
      flightSeatId: selectedSeat.id,
      status: "HELD",
      holdExpiresAt,
    },
  });

  const response = await request(
    `/passenger/bookings/${booking.id}/cancel`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    bookingId: string;
    bookingStatus: string;
    cancelledAt: string;
    releasedSeats: number;
  };

  assert.equal(payload.bookingId, booking.id);
  assert.equal(payload.bookingStatus, "CANCELLED");
  assert.ok(payload.cancelledAt);
  assert.equal(payload.releasedSeats, 1);

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: {
      status: true,
      cancelledAt: true,
      expiresAt: true,
    },
  });

  assert.ok(savedBooking);
  assert.equal(savedBooking.status, "CANCELLED");
  assert.ok(savedBooking.cancelledAt);
  assert.equal(savedBooking.expiresAt, null);

  const savedSeat = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId: booking.id,
      },
      flightSeatId: selectedSeat.id,
    },
    select: {
      status: true,
      holdExpiresAt: true,
    },
  });

  assert.ok(savedSeat);
  assert.equal(savedSeat.status, "RELEASED");
  assert.equal(savedSeat.holdExpiresAt, null);

  // A second cancellation attempt must be rejected.
  const secondResponse = await request(
    `/passenger/bookings/${booking.id}/cancel`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
    },
  );

  assert.equal(secondResponse.status, 409);
  assert.equal(
    await readError(secondResponse),
    "BOOKING_NOT_CANCELLABLE",
  );
});

test("PASSENGER can cancel a confirmed booking without changing its successful payment", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const flightId = `out2-${tag}`;
  const selectedSeat = await prisma.flightSeat.findFirst({
    where: {
      flightId,
      aircraftSeat: {
        seatNumber: "2A",
      },
    },
    select: {
      id: true,
    },
  });

  assert.ok(selectedSeat);

  const confirmedAt = new Date();

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `CANS${tag}`,
      userId: passengerUserId,
      status: "CONFIRMED",
      contactEmail: "confirmed-cancel@example.test",
      currency: "TRY",
      totalAmount: "3500.00",
      confirmedAt,
      passengers: {
        create: {
          type: "ADULT",
          firstName: "Confirmed",
          lastName: "Cancellation",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        },
      },
      flights: {
        create: {
          flightId,
          legType: "OUTBOUND",
          cabinClass: "BUSINESS",
          fareAmount: "3500.00",
        },
      },
    },
    include: {
      passengers: true,
      flights: true,
    },
  });

  createdBookingIds.push(booking.id);

  await prisma.bookingSeat.create({
    data: {
      bookingFlightId: booking.flights[0]!.id,
      bookingPassengerId: booking.passengers[0]!.id,
      flightSeatId: selectedSeat.id,
      status: "CONFIRMED",
      holdExpiresAt: null,
    },
  });

  const transactionReference = `SIM${randomUUID()
    .replace(/-/g, "")
    .toUpperCase()}`;

  const payment = await prisma.payment.create({
    data: {
      bookingId: booking.id,
      amount: "3500.00",
      currency: "TRY",
      method: "SIMULATED",
      status: "SUCCEEDED",
      transactionReference,
    },
  });

  const response = await request(
    `/passenger/bookings/${booking.id}/cancel`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 200);

  const payload = await response.json() as {
    bookingId: string;
    bookingStatus: string;
    releasedSeats: number;
  };

  assert.equal(payload.bookingId, booking.id);
  assert.equal(payload.bookingStatus, "CANCELLED");
  assert.equal(payload.releasedSeats, 1);

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: {
      status: true,
      cancelledAt: true,
    },
  });

  assert.ok(savedBooking);
  assert.equal(savedBooking.status, "CANCELLED");
  assert.ok(savedBooking.cancelledAt);

  const savedPayment = await prisma.payment.findUnique({
    where: { id: payment.id },
    select: {
      status: true,
      transactionReference: true,
    },
  });

  assert.ok(savedPayment);
  assert.equal(savedPayment.status, "SUCCEEDED");
  assert.equal(savedPayment.transactionReference, transactionReference);

  const savedSeat = await prisma.bookingSeat.findFirst({
    where: {
      bookingFlight: {
        bookingId: booking.id,
      },
      flightSeatId: selectedSeat.id,
    },
    select: {
      status: true,
    },
  });

  assert.ok(savedSeat);
  assert.equal(savedSeat.status, "RELEASED");
});

test("PASSENGER cannot cancel another user's booking", async () => {
  const ownerUserId = testUserIds.PASSENGER;
  assert.ok(ownerUserId);

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `OWNC${tag}`,
      userId: ownerUserId,
      status: "PENDING",
      contactEmail: "booking-owner@example.test",
      currency: "TRY",
      totalAmount: "1500.00",
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  createdBookingIds.push(booking.id);

  const anotherUser = await prisma.user.create({
    data: {
      email: `cancel-owner-${randomUUID()}@example.test`,
      passwordHash: "integration-test-unused",
      role: "PASSENGER",
    },
  });

  createdUserIds.push(anotherUser.id);

  const anotherSession = await createSession(anotherUser.id);

  const response = await request(
    `/passenger/bookings/${booking.id}/cancel`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
      cookie: anotherSession.token,
    },
  );

  assert.equal(response.status, 404);
  assert.equal(await readError(response), "BOOKING_NOT_FOUND");

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: {
      status: true,
      cancelledAt: true,
    },
  });

  assert.equal(savedBooking?.status, "PENDING");
  assert.equal(savedBooking?.cancelledAt, null);
});

test("Bookings cannot be cancelled after one of their flights has departed", async () => {
  const passengerUserId = testUserIds.PASSENGER;
  assert.ok(passengerUserId);

  const flightId = `past-${tag}`;

  await createTestFlight({
    id: flightId,
    flightNo: `P${tag}`,
    originAirportId,
    destinationAirportId,
    route: `${originCode} > ${destinationCode}`,
    departureDate: dateInDays(-1),
    departureTime: "12:00",
    status: "ARRIVED",
  });

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `DEPC${tag}`,
      userId: passengerUserId,
      status: "CONFIRMED",
      contactEmail: "departed-flight@example.test",
      currency: "TRY",
      totalAmount: "1500.00",
      confirmedAt: new Date(),
      flights: {
        create: {
          flightId,
          legType: "OUTBOUND",
          cabinClass: "ECONOMY",
          fareAmount: "1500.00",
        },
      },
    },
  });

  createdBookingIds.push(booking.id);

  const response = await request(
    `/passenger/bookings/${booking.id}/cancel`,
    "PASSENGER",
    {
      method: "POST",
      origin: trustedOrigin,
    },
  );

  assert.equal(response.status, 409);
  assert.equal(await readError(response), "BOOKING_DEPARTED");

  const savedBooking = await prisma.booking.findUnique({
    where: { id: booking.id },
    select: {
      status: true,
      cancelledAt: true,
    },
  });

  assert.equal(savedBooking?.status, "CONFIRMED");
  assert.equal(savedBooking?.cancelledAt, null);
});

test("Cancellation endpoint rejects requests without a trusted Origin", async () => {
  const response = await request(
    `/passenger/bookings/${randomUUID()}/cancel`,
    "PASSENGER",
    {
      method: "POST",
    },
  );

  assert.equal(response.status, 403);
  assert.equal(await readError(response), "UNTRUSTED_ORIGIN");
});

export interface PassengerBookingRecord {
  id: string;
  bookingReference: string;
  status: string;
  contactEmail: string;
  contactPhone: string | null;
  currency: string;
  totalAmount: string;
  expiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;

  passengers: Array<{
    id: string;
    type: "ADULT" | "CHILD" | "INFANT";
    firstName: string;
    lastName: string;
    dateOfBirth: string;
  }>;

  flights: Array<{
    id: string;
    legType: "OUTBOUND" | "RETURN";
    cabinClass: string;
    fareAmount: string;

    flight: {
      id: string;
      flightNo: string;
      departureDate: string;
      departureTime: string;
      gate: string | null;
      status: string;

      originAirport: {
        code: string;
        name: string;
      } | null;

      destinationAirport: {
        code: string;
        name: string;
      } | null;
    };

    seats: Array<{
      id: string;
      status: string;
      holdExpiresAt: string | null;
      seatNumber: string;
      bookingPassenger: {
        id: string;
        firstName: string;
        lastName: string;
      };
    }>;
  }>;

  payments: Array<{
    id: string;
    amount: string;
    currency: string;
    method: string;
    status: string;
    transactionReference: string;
    createdAt: string;
  }>;
}

export interface PassengerBookingsResponse {
  bookings: PassengerBookingRecord[];
}