
import type { Prisma } from "../generated/prisma/client.js";

const TERMINAL_STATUSES = ["ARRIVED", "CANCELLED"];
const TURNAROUND_MINUTES = 60;

export interface AircraftScheduleCandidate {
  id: string;
  departureDate: Date;
  departureTime: string;
  originAirportId: string;
  destinationAirportId: string;
  status: string;
}

interface ScheduleFlight {
  id: string;
  departureDate: Date;
  departureTime: string;
  originAirportId: string | null;
  destinationAirportId: string | null;
  status: string;
}

export class AircraftScheduleError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AircraftScheduleError";
  }
}

function getDepartureTimestamp(
  date: Date,
  time: string,
): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return null;
  }

  const dateOnly = date.toISOString().slice(0, 10);
  const timestamp = new Date(
    `${dateOnly}T${time}:00.000Z`,
  ).getTime();

  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Validates the complete active flight schedule of an aircraft.
 *
 * If candidate is provided, it is validated together with the
 * aircraft's existing assignments.
 *
 * If excludeFlightId is provided, that flight is omitted from
 * the schedule. This is useful when validating cancellation
 * or deletion of an assigned flight.
 */
export async function validateAircraftSchedule(
  tx: Prisma.TransactionClient,
  aircraftId: string,
  candidate?: AircraftScheduleCandidate,
  excludeFlightId?: string,
): Promise<void> {
// Serialize schedule changes for the same aircraft.
await tx.$queryRaw<Array<{ id: string }>>`
  SELECT "id"
  FROM "Aircraft"
  WHERE "id" = ${aircraftId}::uuid
  FOR UPDATE
`;
const aircraft = await tx.aircraft.findUnique({
  where: { id: aircraftId },
  select: {
    id: true,
    currentAirportId: true,
    isActive: true,
  },
});

  if (!aircraft) {
    throw new AircraftScheduleError(
      404,
      "AIRCRAFT_NOT_FOUND",
      "Aircraft not found.",
    );
  }
if (!aircraft.isActive) {
  throw new AircraftScheduleError(
    409,
    "AIRCRAFT_INACTIVE",
    "Inactive aircraft cannot be assigned to flights.",
  );
}

  const assignments = await tx.flightAircraft.findMany({
    where: {
      aircraftId,
    },
    select: {
      flight: {
        select: {
          id: true,
          departureDate: true,
          departureTime: true,
          originAirportId: true,
          destinationAirportId: true,
          status: true,
        },
      },
    },
  });

  const schedule: ScheduleFlight[] = assignments
    .map((assignment) => assignment.flight)
    .filter(
      (flight) =>
        flight.id !== excludeFlightId &&
        flight.id !== candidate?.id &&
        !TERMINAL_STATUSES.includes(flight.status),
    );

  if (candidate) {
    schedule.push(candidate);
  }

  if (schedule.length === 0) {
    return;
  }

  if (!aircraft.currentAirportId) {
    throw new AircraftScheduleError(
      409,
      "AIRCRAFT_LOCATION_UNKNOWN",
      "The aircraft current airport must be configured.",
    );
  }

  const now = Date.now();

  const scheduledFlights = schedule.map((flight) => {
    const departureTimestamp = getDepartureTimestamp(
      flight.departureDate,
      flight.departureTime,
    );

    if (departureTimestamp === null) {
      throw new AircraftScheduleError(
        409,
        "INVALID_AIRCRAFT_SCHEDULE",
        "An assigned flight has an invalid departure date or time.",
      );
    }

    if (
      candidate?.id === flight.id &&
      departureTimestamp <= now
    ) {
      throw new AircraftScheduleError(
        409,
        "FLIGHT_DEPARTURE_IN_PAST",
        "The flight must have a future departure time.",
      );
    }

    if (
      candidate?.id !== flight.id &&
      ["SCHEDULED", "DELAYED"].includes(flight.status) &&
      departureTimestamp <= now
    ) {
      throw new AircraftScheduleError(
        409,
        "AIRCRAFT_OPERATIONAL_STATE_UNKNOWN",
        "An assigned flight has a past departure but has not reached a terminal or in-progress status. Update its operational status first.",
      );
    }

    if (
      !flight.originAirportId ||
      !flight.destinationAirportId
    ) {
      throw new AircraftScheduleError(
        409,
        "INVALID_AIRCRAFT_SCHEDULE",
        "An assigned flight is missing its origin or destination airport.",
      );
    }

    return {
      ...flight,
      departureTimestamp,
    };
  });

  scheduledFlights.sort(
    (a, b) =>
      a.departureTimestamp - b.departureTimestamp ||
      a.id.localeCompare(b.id),
  );

  if (
    scheduledFlights[0].originAirportId !==
    aircraft.currentAirportId
  ) {
    throw new AircraftScheduleError(
      409,
      "AIRCRAFT_LOCATION_CONFLICT",
      "The aircraft is not at the origin airport of its first active assigned flight.",
    );
  }

  const routeDurations = await tx.routeDuration.findMany({
    select: {
      originAirportId: true,
      destinationAirportId: true,
      durationMinutes: true,
    },
  });

  const durationMap = new Map(
    routeDurations.map((route) => [
      `${route.originAirportId}|${route.destinationAirportId}`,
      route.durationMinutes,
    ]),
  );

  const scheduledFlightsWithDuration = scheduledFlights.map((flight) => {
  const duration = durationMap.get(
    `${flight.originAirportId}|${flight.destinationAirportId}`,
  );

  if (!duration || duration <= 0) {
    throw new AircraftScheduleError(
      422,
      "ROUTE_NOT_CONFIGURED",
      `No valid route duration is configured for flight ${flight.id}.`,
    );
  }

  return {
    ...flight,
    durationMinutes: duration,
  };
});

for (
  let index = 1;
  index < scheduledFlightsWithDuration.length;
  index++
) {
  const previous = scheduledFlightsWithDuration[index - 1];
  const current = scheduledFlightsWithDuration[index];

    if (
      previous.destinationAirportId !==
      current.originAirportId
    ) {
      throw new AircraftScheduleError(
        409,
        "AIRCRAFT_LOCATION_CONFLICT",
        "The aircraft cannot reach the origin airport of its next assigned flight.",
      );
    }

    const earliestNextDeparture =
      previous.departureTimestamp +
      (previous.durationMinutes + TURNAROUND_MINUTES) * 60_000;

    if (current.departureTimestamp < earliestNextDeparture) {
      throw new AircraftScheduleError(
        409,
        "AIRCRAFT_SCHEDULE_CONFLICT",
        "The aircraft does not have enough time between assigned flights.",
      );
    }
  }
}
