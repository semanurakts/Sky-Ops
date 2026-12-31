import { getIstanbulDepartureTimestamp } from "../lib/time-zone.js";
import type { Prisma } from "../generated/prisma/client.js";

const TERMINAL_STATUSES = ["ARRIVED", "CANCELLED"] as const;

const TURNAROUND_MINUTES = 60;
const DEFAULT_EXISTING_FLIGHT_DURATION_MINUTES = 120;

type AvailabilityDb = Pick<
  Prisma.TransactionClient,
  "personnel" | "flight" | "routeDuration"
>;

export type PersonnelAvailabilityStatus =
  | "AVAILABLE"
  | "BUSY"
  | "LOCATION_MISMATCH"
  | "LOCATION_UNKNOWN";

export interface PersonnelAvailabilityInput {
  originAirportId: string;
  originAirportCode: string;
  departureDate: Date;
  departureTime: string;
  routeDurationMinutes: number;
  excludeFlightId?: string;
  personnelIds?: string[];
}

function departureTimestamp(date: Date, time: string): number {
  try {
    return getIstanbulDepartureTimestamp(date, time);
  } catch {
    return Number.NaN;
  }
}

export async function getPersonnelAvailability(
  db: AvailabilityDb,
  input: PersonnelAvailabilityInput,
) {
  const personnel = await db.personnel.findMany({
    where: input.personnelIds
      ? { id: { in: [...new Set(input.personnelIds)] } }
      : { role: { in: ["Pilot", "Kabin Memuru"] } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      role: true,
      status: true,
      fatiguePoint: true,
      currentAirportId: true,
      currentLocation: true,
      currentAirport: {
        select: {
          code: true,
          name: true,
        },
      },
    },
  });

  if (personnel.length === 0) {
    return [];
  }

  const personnelIds = personnel.map((person) => person.id);

  const candidateStart = departureTimestamp(
    input.departureDate,
    input.departureTime,
  );

  const candidateEnd =
    candidateStart +
    (input.routeDurationMinutes + TURNAROUND_MINUTES) * 60000;

  const endDate = new Date(candidateEnd);

  const endDateOnly = new Date(
    Date.UTC(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth(),
      endDate.getUTCDate(),
    ),
  );

  const [personnelFlights, durations] = await Promise.all([
    db.flight.findMany({
      where: {
        departureDate: {
          lte: endDateOnly,
        },
        status: {
          notIn: [...TERMINAL_STATUSES],
        },
        ...(input.excludeFlightId
          ? { id: { not: input.excludeFlightId } }
          : {}),
        OR: [
          {
            pilotId: {
              in: personnelIds,
            },
          },
          {
            crewAssignments: {
              some: {
                personnelId: {
                  in: personnelIds,
                },
              },
            },
          },
        ],
      },
      select: {
        departureDate: true,
        departureTime: true,
        originAirportId: true,
        destinationAirportId: true,
        pilotId: true,
        crewAssignments: {
          select: {
            personnelId: true,
          },
        },
      },
    }),

    db.routeDuration.findMany({
      select: {
        originAirportId: true,
        destinationAirportId: true,
        durationMinutes: true,
      },
    }),
  ]);

  const durationMap = new Map(
    durations.map((item) => [
      `${item.originAirportId}|${item.destinationAirportId}`,
      item.durationMinutes,
    ]),
  );

  const busyPersonnelIds = new Set<string>();

  for (const flight of personnelFlights) {
    const existingStart = departureTimestamp(
      flight.departureDate,
      flight.departureTime,
    );

    const durationKey =
      `${flight.originAirportId}|${flight.destinationAirportId}`;

    const existingDuration =
      durationMap.get(durationKey) ??
      DEFAULT_EXISTING_FLIGHT_DURATION_MINUTES;

    const existingEnd =
      existingStart +
      (existingDuration + TURNAROUND_MINUTES) * 60000;

    const hasTimeConflict =
      candidateStart < existingEnd &&
      existingStart < candidateEnd;

    if (!hasTimeConflict) {
      continue;
    }

    if (flight.pilotId) {
      busyPersonnelIds.add(flight.pilotId);
    }

    for (const assignment of flight.crewAssignments) {
      busyPersonnelIds.add(assignment.personnelId);
    }
  }

  return personnel.map((person) => {
    const hasNoLocation =
      !person.currentAirportId && !person.currentLocation;

    const hasLocationMismatch =
      (!!person.currentAirportId &&
        person.currentAirportId !== input.originAirportId) ||
      (!!person.currentLocation &&
        person.currentLocation !== input.originAirportCode);

    let availabilityStatus: PersonnelAvailabilityStatus;

    if (hasNoLocation) {
      availabilityStatus = "LOCATION_UNKNOWN";
    } else if (hasLocationMismatch) {
      availabilityStatus = "LOCATION_MISMATCH";
    } else if (busyPersonnelIds.has(person.id)) {
      availabilityStatus = "BUSY";
    } else {
      availabilityStatus = "AVAILABLE";
    }

    return {
      ...person,
      availabilityStatus,
      fatigueWarning: person.fatiguePoint >= 80,
    };
  });
}
