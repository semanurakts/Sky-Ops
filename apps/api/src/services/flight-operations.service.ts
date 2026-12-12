import { prisma } from "../lib/prisma.js";

const TERMINAL_STATUSES = ["ARRIVED", "CANCELLED"];
const DECAY_PER_HOUR = 5;

interface FlightOperationsScope {
  personnelIds?: string[];
  flightIds?: string[];
}

export interface FlightOperationsClock {
  today: string;
  currentMinutes: number;
}

function getLocalClock(date: Date): FlightOperationsClock {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return {
    today: `${year}-${month}-${day}`,
    currentMinutes: date.getHours() * 60 + date.getMinutes(),
  };
}

function getFatigueStatus(fatigue: number): string {
  return fatigue >= 80 ? "Yorgun" : "Müsait";
}

function getFatigueRisk(fatigue: number): string {
  if (fatigue >= 80) return "Yüksek";
  if (fatigue >= 50) return "Orta";
  return "Düşük";
}

function getDepartureTimestamp(date: Date, time: string): number {
  const dateOnly = date.toISOString().slice(0, 10);

  return new Date(`${dateOnly}T${time}:00.000Z`).getTime();
}

export interface FlightOperationsResult {
  decayedPersonnel: number;
  automaticallyArrivedFlights: number;
}

export async function runFlightOperations(
  now: Date = new Date(),
  scope: FlightOperationsScope = {},
  clock: FlightOperationsClock = getLocalClock(now),
): Promise<FlightOperationsResult> {
  if (Number.isNaN(now.getTime())) {
    throw new Error("A valid operation date is required.");
  }

  // 1. Apply one fatigue decay step for every elapsed full hour.
  const decayedPersonnel = await prisma.$transaction(
    async (tx) => {
      const personnel = await tx.personnel.findMany({
where: {
          ...(scope.personnelIds
            ? { id: { in: scope.personnelIds } }
            : {}),
          fatiguePoint: { gt: 0 },
          lastDecayTime: { not: null },
        },
        select: {
          id: true,
          fatiguePoint: true,
          lastDecayTime: true,
        },
      });

      let updatedCount = 0;

      for (const person of personnel) {
        if (!person.lastDecayTime) continue;

        const elapsedHours = Math.floor(
          (now.getTime() - person.lastDecayTime.getTime()) /
            (60 * 60 * 1000),
        );

        if (elapsedHours <= 0) continue;

        const currentFatigue = Math.trunc(person.fatiguePoint ?? 0);

        const newFatigue = Math.max(
          0,
          currentFatigue - elapsedHours * DECAY_PER_HOUR,
        );

        const newDecayTime =
          newFatigue === 0
            ? null
            : new Date(
                person.lastDecayTime.getTime() +
                  elapsedHours * 60 * 60 * 1000,
              );

        await tx.personnel.update({
          where: { id: person.id },
          data: {
            fatiguePoint: newFatigue,
            status: getFatigueStatus(newFatigue),
            risk: getFatigueRisk(newFatigue),
            lastDecayTime: newDecayTime,
          },
        });

        updatedCount++;
      }

      return updatedCount;
    },
    {
      isolationLevel: "Serializable",
    },
  );

  // Use the caller's local calendar date and time for scheduled flight checks.
  const today = new Date(`${clock.today}T00:00:00.000Z`);

  if (
    Number.isNaN(today.getTime()) ||
    today.toISOString().slice(0, 10) !== clock.today ||
    !Number.isInteger(clock.currentMinutes) ||
    clock.currentMinutes < 0 ||
    clock.currentMinutes >= 24 * 60
  ) {
    throw new Error("A valid operation clock is required.");
  }

  const operationMinute =
    today.getTime() + clock.currentMinutes * 60 * 1000;

  // 2. Find flights whose scheduled departure was over 60 minutes ago.
  const candidates = await prisma.flight.findMany({
where: {
      ...(scope.flightIds
        ? { id: { in: scope.flightIds } }
        : {}),
      departureDate: { lte: today },
      status: { notIn: TERMINAL_STATUSES },
    },
    select: {
      id: true,
      departureDate: true,
      departureTime: true,
    },
  });

  let automaticallyArrivedFlights = 0;

  for (const candidate of candidates) {
    const candidateDeparture = getDepartureTimestamp(
      candidate.departureDate,
      candidate.departureTime,
    );

    if (candidateDeparture > operationMinute) continue;

    // 3. Recheck and update each flight inside its own transaction.
    const arrived = await prisma.$transaction(
      async (tx) => {
// Serialize arrival processing for this flight.
await tx.$queryRaw<Array<{ id: string }>>`
  SELECT "id"
  FROM "Flight"
  WHERE "id" = ${candidate.id}
  FOR UPDATE
`;
        const flight = await tx.flight.findUnique({
  where: { id: candidate.id },
});

        if (
          !flight ||
          TERMINAL_STATUSES.includes(flight.status)
        ) {
          return false;
        }
// Load related records sequentially to avoid concurrent
// queries on the same interactive transaction connection.
const destinationAirport = flight.destinationAirportId
  ? await tx.airport.findUnique({
      where: {
        id: flight.destinationAirportId,
      },
      select: {
        id: true,
        code: true,
      },
    })
  : null;

const crewAssignments = await tx.flightCrewAssignment.findMany({
  where: {
    flightId: flight.id,
  },
  select: {
    personnelId: true,
  },
});

const aircraftAssignment = await tx.flightAircraft.findUnique({
  where: {
    flightId: flight.id,
  },
  select: {
    aircraftId: true,
  },
});

        const departureTimestamp = getDepartureTimestamp(
          flight.departureDate,
          flight.departureTime,
        );

if (
  !flight.originAirportId ||
  !flight.destinationAirportId
) {
  return false;
}

const routeDuration = await tx.routeDuration.findUnique({
  where: {
    originAirportId_destinationAirportId: {
      originAirportId: flight.originAirportId,
      destinationAirportId: flight.destinationAirportId,
    },
  },
});

// Never mark a flight as arrived without a configured route duration.
if (!routeDuration || routeDuration.durationMinutes <= 0) {
  return false;
}

const scheduledArrivalTimestamp =
  departureTimestamp + routeDuration.durationMinutes * 60_000;

if (scheduledArrivalTimestamp > operationMinute) {
  return false;
}

        const personnelIds = [
          ...new Set(
            [
              flight.pilotId,
...crewAssignments.map(
  (assignment) => assignment.personnelId,
),
            ].filter(
              (id): id is string =>
                typeof id === "string" && id.length > 0,
            ),
          ),
        ];

const destinationCode =
  destinationAirport?.code ??
  flight.route.split(" > ")[1]?.trim();

const destinationAirportId =
  destinationAirport?.id ??
  flight.destinationAirportId;

        if (personnelIds.length > 0 && destinationCode) {
          await tx.personnel.updateMany({
            where: {
              id: { in: personnelIds },
            },
            data: {
              currentLocation: destinationCode,
              ...(destinationAirportId
                ? { currentAirportId: destinationAirportId }
                : {}),
            },
          });
        }
if (aircraftAssignment && flight.destinationAirportId) {
  await tx.aircraft.update({
    where: {
      id: aircraftAssignment.aircraftId,
    },
    data: {
      currentAirportId: flight.destinationAirportId,
    },
  });
}

        await tx.flight.update({
          where: { id: flight.id },
          data: { status: "ARRIVED" },
        });

        return true;
      },
      {
        isolationLevel: "Serializable",
      },
    );

    if (arrived) {
      automaticallyArrivedFlights++;
    }
  }

  return {
    decayedPersonnel,
    automaticallyArrivedFlights,
  };
}