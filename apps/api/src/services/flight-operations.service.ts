import { prisma } from "../lib/prisma.js";
import { applyFlightArrivalOperations } from "./flight-arrival.service.js";

const TERMINAL_STATUSES = ["ARRIVED", "CANCELLED"];
const DECAY_PER_HOUR = 5;
const ARRIVAL_BUFFER_MINUTES = 60;
const BOARDING_LEAD_MINUTES = 45;
const FLIGHT_TIME_ZONE = "Europe/Istanbul";

interface FlightOperationsScope {
  personnelIds?: string[];
  flightIds?: string[];
}

export interface FlightOperationsClock {
  today: string;
  currentMinutes: number;
}

function getFatigueStatus(fatigue: number): string {
  return fatigue >= 80 ? "Yorgun" : "Müsait";
}

function getLocalClock(date: Date): FlightOperationsClock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: FLIGHT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const getPart = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    today: `${getPart("year")}-${getPart("month")}-${getPart("day")}`,
    currentMinutes:
      Number(getPart("hour")) * 60 + Number(getPart("minute")),
  };
}

function getIstanbulTimestamp(dateOnly: string, time: string): number {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);

  const localTimestamp = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    minute,
  );

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: FLIGHT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(localTimestamp));

  const getPart = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);

  const localTimestampAsUtc = Date.UTC(
    getPart("year"),
    getPart("month") - 1,
    getPart("day"),
    getPart("hour"),
    getPart("minute"),
  );

  return localTimestamp - (localTimestampAsUtc - localTimestamp);
}

function getDepartureTimestamp(date: Date, time: string): number {
  const dateOnly = date.toISOString().slice(0, 10);

  return getIstanbulTimestamp(dateOnly, time);
}

function getFatigueRisk(fatigue: number): string {
  if (fatigue >= 80) return "Yüksek";
  if (fatigue >= 50) return "Orta";
  return "Düşük";
}

export interface FlightOperationsResult {
  decayedPersonnel: number;
  automaticallyBoardedFlights: number;
  automaticallyDepartedFlights: number;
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

const currentHour = Math.floor(clock.currentMinutes / 60);
const currentMinute = clock.currentMinutes % 60;

const operationTime = `${String(currentHour).padStart(2, "0")}:${String(
  currentMinute,
).padStart(2, "0")}`;

const operationMinute = getIstanbulTimestamp(
  clock.today,
  operationTime,
);

// 2. Automatically transition scheduled flights to BOARDING and DEPARTED.
const statusCandidates = await prisma.flight.findMany({
  where: {
    ...(scope.flightIds
      ? { id: { in: scope.flightIds } }
      : {}),
    status: {
      in: ["SCHEDULED", "DELAYED", "BOARDING"],
    },
  },
  select: {
    id: true,
  },
});

let automaticallyBoardedFlights = 0;
let automaticallyDepartedFlights = 0;

for (const candidate of statusCandidates) {
  const transitions = await prisma.$transaction(
    async (tx) => {
      // Prevent concurrent processing of the same flight.
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Flight"
        WHERE "id" = ${candidate.id}
        FOR UPDATE
      `;

      const flight = await tx.flight.findUnique({
        where: { id: candidate.id },
        select: {
          status: true,
          departureDate: true,
          departureTime: true,
        },
      });

      if (!flight) {
        return {
          boarded: false,
          departed: false,
        };
      }

      const departureTimestamp = getDepartureTimestamp(
        flight.departureDate,
        flight.departureTime,
      );

      // SCHEDULED / DELAYED -> BOARDING (45 minutes before departure).
      if (
        flight.status === "SCHEDULED" ||
        flight.status === "DELAYED"
      ) {
        if (
          operationMinute <
          departureTimestamp - BOARDING_LEAD_MINUTES * 60_000
        ) {
          return {
            boarded: false,
            departed: false,
          };
        }

        await tx.flight.update({
          where: { id: candidate.id },
          data: {
            status: "BOARDING",
          },
        });

        // If the scheduler was late, continue to DEPARTED in this run.
        if (operationMinute >= departureTimestamp) {
          await tx.flight.update({
            where: { id: candidate.id },
            data: {
              status: "DEPARTED",
              actualDepartureAt: new Date(operationMinute),
            },
          });

          return {
            boarded: true,
            departed: true,
          };
        }

        return {
          boarded: true,
          departed: false,
        };
      }

      // BOARDING -> DEPARTED (at scheduled departure time).
      if (
        flight.status === "BOARDING" &&
        operationMinute >= departureTimestamp
      ) {
        await tx.flight.update({
          where: { id: candidate.id },
          data: {
            status: "DEPARTED",
            actualDepartureAt: new Date(operationMinute),
          },
        });

        return {
          boarded: false,
          departed: true,
        };
      }

      return {
        boarded: false,
        departed: false,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );

  if (transitions.boarded) {
    automaticallyBoardedFlights++;
  }

  if (transitions.departed) {
    automaticallyDepartedFlights++;
  }
}

// 2. Only flights with a recorded actual departure can arrive automatically.
const candidates = await prisma.flight.findMany({
  where: {
    ...(scope.flightIds
      ? { id: { in: scope.flightIds } }
      : {}),
    status: "DEPARTED",
    actualDepartureAt: { not: null },
  },
  select: {
    id: true,
    actualDepartureAt: true,
  },
});

  let automaticallyArrivedFlights = 0;

  for (const candidate of candidates) {
if (
  !candidate.actualDepartureAt ||
  candidate.actualDepartureAt.getTime() > operationMinute
) {
  continue;
}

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
  flight.status !== "DEPARTED" ||
  !flight.actualDepartureAt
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

const departureTimestamp = flight.actualDepartureAt.getTime();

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
  departureTimestamp +
  (routeDuration.durationMinutes + ARRIVAL_BUFFER_MINUTES) * 60_000;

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

if (personnelIds.length === 0 || !destinationAirport) {
  return false;
}

const personnel = await tx.personnel.findMany({
  where: {
    id: { in: personnelIds },
  },
  select: {
    id: true,
    fatiguePoint: true,
    dailyFlightHours: true,
  },
});

if (personnel.length !== personnelIds.length) {
  return false;
}

await applyFlightArrivalOperations(tx, {
  destinationAirportId: flight.destinationAirportId,
  destinationAirportCode: destinationAirport.code,
  departureTime: flight.departureTime,
  routeDurationMinutes: routeDuration.durationMinutes,
  personnel,
  aircraftId: aircraftAssignment?.aircraftId ?? null,
  arrivalTime: new Date(operationMinute),
});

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
  automaticallyBoardedFlights,
  automaticallyDepartedFlights,
  automaticallyArrivedFlights,
};
}