
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { prisma } from "../lib/prisma.js";
import {
  AircraftScheduleError,
  validateAircraftSchedule,
  type AircraftScheduleCandidate,
} from "./aircraft-schedule.service.js";

const createdAircraftIds: string[] = [];
const createdFlightIds: string[] = [];

let countryId = "";
let cityIds: string[] = [];
let airportIds: string[] = [];
let routeDurationIds: string[] = [];
let flightDate: Date;

let testCounter = 0;

function nextId(prefix: string): string {
  testCounter++;

  return `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 7)}-${testCounter}`;
}

async function createAircraft(
  currentAirportId: string | null,
  isActive = true,
): Promise<string> {
  const aircraft = await prisma.aircraft.create({
    data: {
      registration: nextId("AC"),
      manufacturer: "Test Manufacturer",
      model: "Test Aircraft",
      currentAirportId,
      isActive,
    },
  });

  createdAircraftIds.push(aircraft.id);

  return aircraft.id;
}

async function createFlight(
  originAirportId: string,
  destinationAirportId: string,
  departureTime: string,
): Promise<string> {
  const id = nextId("FL");

  await prisma.flight.create({
    data: {
      id,
      flightNo: id,
      route: `${originAirportId} > ${destinationAirportId}`,
      departureDate: flightDate,
      departureTime,
      originAirportId,
      destinationAirportId,
      status: "SCHEDULED",
    },
  });

  createdFlightIds.push(id);

  return id;
}

function candidate(
  id: string,
  originAirportId: string,
  destinationAirportId: string,
  departureTime: string,
): AircraftScheduleCandidate {
  return {
    id,
    departureDate: flightDate,
    departureTime,
    originAirportId,
    destinationAirportId,
    status: "SCHEDULED",
  };
}

async function validate(
  aircraftId: string,
  flight: AircraftScheduleCandidate,
): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await validateAircraftSchedule(tx, aircraftId, flight);
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

async function expectScheduleError(
  promise: Promise<void>,
  expectedCode: string,
): Promise<void> {
  await assert.rejects(
    promise,
    (error: unknown) =>
      error instanceof AircraftScheduleError &&
      error.code === expectedCode,
  );
}

before(async () => {
  const tag = randomUUID().replace(/-/g, "").slice(0, 7).toUpperCase();

  countryId = `SC${tag}`;
  cityIds = [`SC1-${tag}`, `SC2-${tag}`, `SC3-${tag}`];
  airportIds = [`SA-${tag}`, `SB-${tag}`, `SC-${tag}`];

  await prisma.country.create({
    data: {
      id: countryId,
      name: "Schedule Test Country",
    },
  });

  await prisma.city.createMany({
    data: cityIds.map((id, index) => ({
      id,
      name: `Schedule Test City ${index + 1}`,
      countryId,
    })),
  });

  await prisma.airport.createMany({
    data: airportIds.map((id, index) => ({
      id,
      code: `S${tag}${index}`,
      name: `Schedule Test Airport ${index + 1}`,
      cityId: cityIds[index],
    })),
  });

  const routes = [
    {
      id: `RD1-${tag}`,
      originAirportId: airportIds[0],
      destinationAirportId: airportIds[1],
      durationMinutes: 90,
    },
    {
      id: `RD2-${tag}`,
      originAirportId: airportIds[1],
      destinationAirportId: airportIds[2],
      durationMinutes: 60,
    },
    {
      id: `RD3-${tag}`,
      originAirportId: airportIds[0],
      destinationAirportId: airportIds[2],
      durationMinutes: 120,
    },
  ];

  await prisma.routeDuration.createMany({
    data: routes,
  });

  routeDurationIds = routes.map((route) => route.id);

  flightDate = new Date();
  flightDate.setUTCHours(0, 0, 0, 0);
  flightDate.setUTCDate(flightDate.getUTCDate() + 10);
});

after(async () => {
  if (createdFlightIds.length > 0) {
    await prisma.flight.deleteMany({
      where: {
        id: { in: createdFlightIds },
      },
    });
  }

  if (createdAircraftIds.length > 0) {
    await prisma.aircraft.deleteMany({
      where: {
        id: { in: createdAircraftIds },
      },
    });
  }

  if (routeDurationIds.length > 0) {
    await prisma.routeDuration.deleteMany({
      where: {
        id: { in: routeDurationIds },
      },
    });
  }

  if (airportIds.length > 0) {
    await prisma.airport.deleteMany({
      where: {
        id: { in: airportIds },
      },
    });
  }

  if (cityIds.length > 0) {
    await prisma.city.deleteMany({
      where: {
        id: { in: cityIds },
      },
    });
  }

  if (countryId) {
    await prisma.country.deleteMany({
      where: { id: countryId },
    });
  }

  await prisma.$disconnect();
});

test("A valid first flight can be assigned from the aircraft current airport", async () => {
  const aircraftId = await createAircraft(airportIds[0]);

  await assert.doesNotReject(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[0],
        airportIds[1],
        "09:00",
      ),
    ),
  );
});

test("Aircraft without a known location cannot receive a flight", async () => {
  const aircraftId = await createAircraft(null);

  await expectScheduleError(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[0],
        airportIds[1],
        "09:00",
      ),
    ),
    "AIRCRAFT_LOCATION_UNKNOWN",
  );
});

test("A flight from a different airport is rejected", async () => {
  const aircraftId = await createAircraft(airportIds[0]);

  await expectScheduleError(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[1],
        airportIds[2],
        "09:00",
      ),
    ),
    "AIRCRAFT_LOCATION_CONFLICT",
  );
});

test("Sequential flights are accepted with the required turnaround", async () => {
  const aircraftId = await createAircraft(airportIds[0]);

  const previousFlightId = await createFlight(
    airportIds[0],
    airportIds[1],
    "09:00",
  );

  await prisma.flightAircraft.create({
    data: {
      flightId: previousFlightId,
      aircraftId,
    },
  });

  await assert.doesNotReject(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[1],
        airportIds[2],
        "11:30",
      ),
    ),
  );
});

test("Flights without enough turnaround time are rejected", async () => {
  const aircraftId = await createAircraft(airportIds[0]);

  const previousFlightId = await createFlight(
    airportIds[0],
    airportIds[1],
    "09:00",
  );

  await prisma.flightAircraft.create({
    data: {
      flightId: previousFlightId,
      aircraftId,
    },
  });

  await expectScheduleError(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[1],
        airportIds[2],
        "11:29",
      ),
    ),
    "AIRCRAFT_SCHEDULE_CONFLICT",
  );
});

test("A later flight from the wrong airport is rejected", async () => {
  const aircraftId = await createAircraft(airportIds[0]);

  const previousFlightId = await createFlight(
    airportIds[0],
    airportIds[1],
    "09:00",
  );

  await prisma.flightAircraft.create({
    data: {
      flightId: previousFlightId,
      aircraftId,
    },
  });

  await expectScheduleError(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[0],
        airportIds[2],
        "11:30",
      ),
    ),
    "AIRCRAFT_LOCATION_CONFLICT",
  );
});

test("Inactive aircraft cannot receive a flight", async () => {
  const aircraftId = await createAircraft(
    airportIds[0],
    false,
  );

  await expectScheduleError(
    validate(
      aircraftId,
      candidate(
        nextId("CF"),
        airportIds[0],
        airportIds[1],
        "09:00",
      ),
    ),
    "AIRCRAFT_INACTIVE",
  );
});