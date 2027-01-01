import { runFlightOperations } from "../services/flight-operations.service.js";
import {
  AircraftScheduleError,
  validateAircraftSchedule,
} from "../services/aircraft-schedule.service.js";
import { randomBytes } from "node:crypto";
import { Router, type NextFunction, type Response } from "express";
import type { Prisma } from "../generated/prisma/client.js";

import { prisma } from "../lib/prisma.js";
import { getIstanbulDepartureTimestamp } from "../lib/time-zone.js";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";
import { applyFlightArrivalOperations } from "../services/flight-arrival.service.js";
import { getPersonnelAvailability } from "../services/personnel-availability.service.js";

const router = Router();

const TERMINAL_STATUSES = ["ARRIVED", "CANCELLED"];
const EDITABLE_STATUSES = ["SCHEDULED", "DELAYED"];
const VALID_STATUSES = [
  "SCHEDULED",
  "BOARDING",
  "DEPARTED",
  "ARRIVED",
  "DELAYED",
  "CANCELLED",
];

const MAX_PAGE_SIZE = 50;
const CREW_MIN = 2;
const CREW_MAX = 8;
const GATE_BUFFER_MINUTES = 45;

const CABIN_CLASSES = ["ECONOMY", "BUSINESS", "FIRST"] as const;

type CabinClass = (typeof CABIN_CLASSES)[number];

interface FlightFareInput {
  cabinClass: CabinClass;
  adultPrice: number;
  childPrice: number;
  infantPrice: number;
}

interface FlightFarePayload {
  currency: string;
  fares: FlightFareInput[];
}

class FlightApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "FlightApiError";
  }
}

interface FlightInput {
  airlineId: string;
  flightNumber: string;
  originAirportId: string;
  destinationAirportId: string;
  departureDate: Date;
  departureTime: string;
  gate: string;
  pilotId: string;
  crewIds: string[];
  status: "SCHEDULED" | "DELAYED";
  fatigueApprovalReason: string;
}

interface FlightActor {
  userId: string;
  email: string;
  role: "SYSTEM_ADMIN" | "OPERATIONS_ADMIN" | "STAFF" | "PASSENGER";
  sessionId: string;
}

function getSingleRouteParam(
  value: string | string[] | undefined,
): string | undefined {
  if (typeof value === "string") {
    return value;
  }

  return Array.isArray(value) && value.length === 1
    ? value[0]
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(
  body: Record<string, unknown>,
  field: string,
): string {
  return typeof body[field] === "string" ? body[field].trim() : "";
}

function parseFlightFareInput(value: unknown): FlightFarePayload {
  if (!isRecord(value)) {
    throw new FlightApiError(
      400,
      "INVALID_BODY",
      "A valid JSON object is required.",
    );
  }

  const currency =
    value.currency === undefined
      ? "TRY"
      : typeof value.currency === "string"
        ? value.currency.trim().toUpperCase()
        : "";

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new FlightApiError(
      400,
      "INVALID_CURRENCY",
      "Currency must be a valid three-letter code.",
    );
  }

  if (
    !Array.isArray(value.fares) ||
    value.fares.length === 0 ||
    value.fares.length > CABIN_CLASSES.length
  ) {
    throw new FlightApiError(
      400,
      "INVALID_FARES",
      "Between one and three cabin fares are required.",
    );
  }

  const seenCabins = new Set<string>();

  function parsePrice(price: unknown, field: string): number {
    const text =
      typeof price === "number" && Number.isFinite(price)
        ? price.toString()
        : typeof price === "string"
          ? price.trim()
          : "";

    if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(text)) {
      throw new FlightApiError(
        400,
        "INVALID_FARE_AMOUNT",
        `${field} must be a non-negative amount with at most two decimal places.`,
      );
    }

    return Number(text);
  }

  const fares = value.fares.map((item): FlightFareInput => {
    if (!isRecord(item)) {
      throw new FlightApiError(
        400,
        "INVALID_FARE",
        "Every fare must be a valid object.",
      );
    }

    const cabinClass = item.cabinClass;

    if (
      typeof cabinClass !== "string" ||
      !CABIN_CLASSES.includes(cabinClass as CabinClass)
    ) {
      throw new FlightApiError(
        400,
        "INVALID_CABIN_CLASS",
        "Cabin class must be ECONOMY, BUSINESS or FIRST.",
      );
    }

    if (seenCabins.has(cabinClass)) {
      throw new FlightApiError(
        400,
        "DUPLICATE_CABIN_CLASS",
        "Each cabin class can only be defined once.",
      );
    }

    seenCabins.add(cabinClass);

    return {
      cabinClass: cabinClass as CabinClass,
      adultPrice: parsePrice(item.adultPrice, "adultPrice"),
      childPrice: parsePrice(item.childPrice, "childPrice"),
      infantPrice: parsePrice(item.infantPrice, "infantPrice"),
    };
  });

  return {
    currency,
    fares,
  };
}

function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return date;
}

function departureTimestamp(date: Date, time: string): number {
  try {
    return getIstanbulDepartureTimestamp(date, time);
  } catch {
    return Number.NaN;
  }
}

function isEditable(flight: {
  status: string;
  departureDate: Date;
  departureTime: string;
}): boolean {
  return (
    EDITABLE_STATUSES.includes(flight.status) &&
    departureTimestamp(flight.departureDate, flight.departureTime) > Date.now()
  );
}

function parseFlightInput(value: unknown): FlightInput {
  if (!isRecord(value)) {
    throw new FlightApiError(400, "INVALID_BODY", "A valid JSON object is required.");
  }

  const airlineId = readString(value, "airlineId");
  const flightNumberInput = readString(value, "flightNumber");
  const originAirportId = readString(value, "originAirportId");
  const destinationAirportId = readString(value, "destinationAirportId");
  const departureDateValue = readString(value, "departureDate");
  const departureTime = readString(value, "departureTime");
  const gateInput = readString(value, "gate").trim().toUpperCase();
  const pilotId = readString(value, "pilotId");
  const crewIdsValue = value.crewIds;
  const requestedStatus =
    value.status === undefined
      ? "SCHEDULED"
      : readString(value, "status");

      const fatigueApprovalReasonValue = value.fatigueApprovalReason;

if (
  fatigueApprovalReasonValue !== undefined &&
  fatigueApprovalReasonValue !== null &&
  typeof fatigueApprovalReasonValue !== "string"
) {
  throw new FlightApiError(
    400,
    "INVALID_FATIGUE_APPROVAL_REASON",
    "Fatigue approval reason must be a text value.",
  );
}

const fatigueApprovalReason =
  typeof fatigueApprovalReasonValue === "string"
    ? fatigueApprovalReasonValue.trim()
    : "";

if (fatigueApprovalReason.length > 500) {
  throw new FlightApiError(
    400,
    "INVALID_FATIGUE_APPROVAL_REASON",
    "Fatigue approval reason cannot exceed 500 characters.",
  );
}

  if (
    requestedStatus !== "SCHEDULED" &&
    requestedStatus !== "DELAYED"
  ) {
    throw new FlightApiError(
      400,
      "INVALID_INITIAL_STATUS",
      "A new flight can start only as SCHEDULED or DELAYED.",
    );
  }

  if (
    !airlineId ||
    !originAirportId ||
    !destinationAirportId ||
    !pilotId ||
    !gateInput ||
    !flightNumberInput ||
    !departureDateValue ||
    !departureTime
  ) {
    throw new FlightApiError(
      400,
      "MISSING_FIELDS",
      "All required flight fields must be provided.",
    );
  }

  if (
    airlineId.length > 20 ||
    originAirportId.length > 20 ||
    destinationAirportId.length > 20 ||
    pilotId.length > 20
  ) {
    throw new FlightApiError(
      400,
      "INVALID_FIELDS",
      "One or more fields are too long.",
    );
  }

  const gateMatch = /^([A-Z])-?(\d{1,2})$/.exec(gateInput);
  const gateNumber = gateMatch ? Number(gateMatch[2]) : 0;

  if (!gateMatch || gateNumber < 1 || gateNumber > 99) {
    throw new FlightApiError(
      400,
      "INVALID_GATE_NUMBER",
      "Gate must contain one letter and a number between 01 and 99, for example A-01.",
    );
  }

  const gate = `${gateMatch[1]}-${String(gateNumber).padStart(2, "0")}`;

  if (!/^\d{1,4}$/.test(flightNumberInput)) {
    throw new FlightApiError(
      400,
      "INVALID_FLIGHT_NUMBER",
      "Flight number must contain between 1 and 4 digits.",
    );
  }

  const flightNumber = String(
    Math.max(1, Number(flightNumberInput)),
  ).padStart(4, "0");

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(departureTime)) {
    throw new FlightApiError(
      400,
      "INVALID_DEPARTURE_TIME",
      "Departure time must use HH:MM format.",
    );
  }

  const departureDate = parseDateOnly(departureDateValue);

  if (!departureDate) {
    throw new FlightApiError(
      400,
      "INVALID_DEPARTURE_DATE",
      "Departure date must be a valid YYYY-MM-DD date.",
    );
  }

  if (departureTimestamp(departureDate, departureTime) <= Date.now()) {
    throw new FlightApiError(
      400,
      "DEPARTURE_IN_PAST",
      "A new or edited flight must have a future departure time.",
    );
  }

  if (originAirportId === destinationAirportId) {
    throw new FlightApiError(
      400,
      "INVALID_ROUTE",
      "Origin and destination airports must be different.",
    );
  }

  if (!Array.isArray(crewIdsValue) || !crewIdsValue.every(
    (id) => typeof id === "string" && id.trim().length > 0 && id.length <= 20,
  )) {
    throw new FlightApiError(
      400,
      "INVALID_CREW",
      "Crew IDs must be an array of valid personnel IDs.",
    );
  }

  const crewIds = crewIdsValue.map((id) => id.trim());

  if (crewIds.length < CREW_MIN || crewIds.length > CREW_MAX) {
    throw new FlightApiError(
      400,
      "INVALID_CREW_COUNT",
      `A flight must have between ${CREW_MIN} and ${CREW_MAX} cabin crew members.`,
    );
  }

  if (new Set(crewIds).size !== crewIds.length || crewIds.includes(pilotId)) {
    throw new FlightApiError(
      400,
      "DUPLICATE_PERSONNEL",
      "Personnel assignments must be unique and the pilot cannot be cabin crew.",
    );
  }

  return {
    airlineId,
    flightNumber,
    originAirportId,
    destinationAirportId,
    departureDate,
    departureTime,
    gate,
    pilotId,
    crewIds,
    status: requestedStatus,
    fatigueApprovalReason,
  };
}

function serializeFlight(flight: {
  id: string;
  flightNo: string;
  route: string;
  departureDate: Date;
  departureTime: string;
  gate: string | null;
  status: string;
}) {
  return {
    ...flight,
    departureDate: flight.departureDate.toISOString().slice(0, 10),
  };
}

function isPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

function handleError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof FlightApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
    return;
  }

  if (error instanceof AircraftScheduleError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
    return;
  }

  if (isPrismaCode(error, "P2034")) {
    res.status(409).json({
      error: {
        code: "CONCURRENT_FLIGHT_MODIFICATION",
        message: "Another flight operation conflicted with this request. Please retry.",
      },
    });
    return;
  }

  if (isPrismaCode(error, "P2003")) {
    res.status(422).json({
      error: {
        code: "INVALID_REFERENCE",
        message: "A referenced airline, airport or personnel record does not exist.",
      },
    });
    return;
  }

  next(error);
}

async function saveFlight(
  input: FlightInput,
  actor: FlightActor,
  flightId?: string,
) {
  return prisma.$transaction(
    async (tx) => {
      // Serialize flight updates with aircraft assignment operations.
      if (flightId) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Flight"
          WHERE "id" = ${flightId}
          FOR UPDATE
        `;
      }

      const currentFlight = flightId
        ? await tx.flight.findUnique({ where: { id: flightId } })
        : null;

      if (flightId && !currentFlight) {
        throw new FlightApiError(404, "FLIGHT_NOT_FOUND", "Flight not found.");
      }

      if (currentFlight && !isEditable(currentFlight)) {
        throw new FlightApiError(
          409,
          "FLIGHT_LOCKED",
          "This flight can no longer be edited.",
        );
      }

      const airline = await tx.airline.findUnique({
        where: { id: input.airlineId },
      });

      const origin = await tx.airport.findUnique({
        where: { id: input.originAirportId },
      });

      const destination = await tx.airport.findUnique({
        where: { id: input.destinationAirportId },
      });

      if (!airline || !origin || !destination) {
        throw new FlightApiError(
          422,
          "INVALID_REFERENCE",
          "The selected airline or airport does not exist.",
        );
      }

      if (
        origin.id === destination.id ||
        origin.cityId === destination.cityId
      ) {
        throw new FlightApiError(
          400,
          "INVALID_ROUTE",
          "Origin and destination airports must be in different cities.",
        );
      }

      const routeDuration = await tx.routeDuration.findUnique({
        where: {
          originAirportId_destinationAirportId: {
            originAirportId: origin.id,
            destinationAirportId: destination.id,
          },
        },
      });

      if (!routeDuration) {
        throw new FlightApiError(
          422,
          "ROUTE_NOT_CONFIGURED",
          "No route duration is configured for the selected airport pair.",
        );
      }

      const flightNo = `${airline.code}-${input.flightNumber.padStart(4, "0")}`;
      const excludedId = flightId ? { id: { not: flightId } } : {};

      const duplicateFlight = await tx.flight.findFirst({
        where: {
          flightNo: {
            equals: flightNo,
            mode: "insensitive",
          },
          status: { notIn: TERMINAL_STATUSES },
          ...excludedId,
        },
      });

      if (duplicateFlight) {
        throw new FlightApiError(
          409,
          "DUPLICATE_FLIGHT_NUMBER",
          "An active flight with this flight number already exists.",
        );
      }

      const gateFlights = await tx.flight.findMany({
        where: {
          departureDate: input.departureDate,
          originAirportId: origin.id,
          gate: {
            equals: input.gate,
            mode: "insensitive",
          },
          status: { notIn: TERMINAL_STATUSES },
          ...excludedId,
        },
        select: {
          id: true,
          departureTime: true,
        },
      });

      const candidateStart = departureTimestamp(
        input.departureDate,
        input.departureTime,
      );

      for (const existing of gateFlights) {
        const existingStart = departureTimestamp(
          input.departureDate,
          existing.departureTime,
        );

        const difference = Math.abs(candidateStart - existingStart) / 60000;

        if (difference < GATE_BUFFER_MINUTES) {
          throw new FlightApiError(
            409,
            "GATE_CONFLICT",
            "The selected gate is already assigned to a nearby departure.",
          );
        }
      }

            const assignedPersonnel = await getPersonnelAvailability(tx, {
  originAirportId: origin.id,
  originAirportCode: origin.code,
  departureDate: input.departureDate,
  departureTime: input.departureTime,
  routeDurationMinutes: routeDuration.durationMinutes,
  excludeFlightId: flightId,
  personnelIds: [input.pilotId, ...input.crewIds],
});

const pilot = assignedPersonnel.find(
  (person) => person.id === input.pilotId,
);

const crew = input.crewIds.map((id) =>
  assignedPersonnel.find((person) => person.id === id),
);

if (
  !pilot ||
  pilot.role !== "Pilot" ||
  crew.some(
    (person) => !person || person.role !== "Kabin Memuru",
  )
) {
  throw new FlightApiError(
    422,
    "INVALID_PERSONNEL_ROLE",
    "The selected pilot and cabin crew must have the correct personnel roles.",
  );
}

for (const person of [pilot, ...crew]) {
  if (!person) continue;

  if (person.availabilityStatus === "LOCATION_UNKNOWN") {
    throw new FlightApiError(
      409,
      "PERSONNEL_LOCATION_UNKNOWN",
      `${person.name} has no known current airport location.`,
    );
  }

  if (person.availabilityStatus === "LOCATION_MISMATCH") {
    throw new FlightApiError(
      409,
      "PERSONNEL_LOCATION_CONFLICT",
      `${person.name} is not currently assigned to the origin airport.`,
    );
  }

  if (person.availabilityStatus === "BUSY") {
    throw new FlightApiError(
      409,
      "PERSONNEL_SCHEDULE_CONFLICT",
      `${person.name} is already assigned to another flight during this period.`,
    );
  }
}

const highFatiguePersonnel = [pilot, ...crew].flatMap((person) =>
  person && person.fatigueWarning ? [person] : [],
);

if (highFatiguePersonnel.length > 0) {
  if (
    actor.role !== "SYSTEM_ADMIN" &&
    actor.role !== "OPERATIONS_ADMIN"
  ) {
    throw new FlightApiError(
      403,
      "FATIGUE_APPROVAL_FORBIDDEN",
      "Only system administrators and operations administrators can approve high-fatigue personnel assignments.",
    );
  }

  if (!input.fatigueApprovalReason) {
    throw new FlightApiError(
      400,
      "FATIGUE_APPROVAL_REASON_REQUIRED",
      "A reason is required to approve high-fatigue personnel assignments.",
    );
  }
}

      // Revalidate the aircraft schedule before changing an assigned flight.
      if (currentFlight) {
        const aircraftAssignment = await tx.flightAircraft.findUnique({
          where: {
            flightId: currentFlight.id,
          },
          select: {
            aircraftId: true,
          },
        });

        if (aircraftAssignment) {
          await validateAircraftSchedule(
            tx,
            aircraftAssignment.aircraftId,
            {
              id: currentFlight.id,
              departureDate: input.departureDate,
              departureTime: input.departureTime,
              originAirportId: origin.id,
              destinationAirportId: destination.id,
              status: currentFlight.status,
            },
          );
        }
      }

      const data = {
        flightNo,
        route: `${origin.code} > ${destination.code}`,
        departureDate: input.departureDate,
        departureTime: input.departureTime,
        gate: input.gate,
        airlineId: airline.id,
        originAirportId: origin.id,
        destinationAirportId: destination.id,
        pilotId: pilot.id,
      };

      let savedFlight;

      if (currentFlight) {
        await tx.flightCrewAssignment.deleteMany({
          where: { flightId: currentFlight.id },
        });

        savedFlight = await tx.flight.update({
          where: { id: currentFlight.id },
          data,
        });
      } else {
        savedFlight = await tx.flight.create({
          data: {
            id: randomBytes(10).toString("hex"),
            ...data,
            status: input.status,
          },
        });
      }

      if (highFatiguePersonnel.length > 0) {
  await tx.personnelFatigueApproval.createMany({
    data: highFatiguePersonnel.map((person) => ({
      flightId: savedFlight.id,
      flightNo: savedFlight.flightNo,
      personnelId: person.id,
      personnelName: person.name,
      approverUserId: actor.userId,
      approverEmail: actor.email,
      approverRole: actor.role,
      approverSessionId: actor.sessionId,
      approvedFatiguePoint: person.fatiguePoint,
      reason: input.fatigueApprovalReason,
    })),
  });
}

      await tx.flightCrewAssignment.createMany({
        data: input.crewIds.map((personnelId) => ({
          flightId: savedFlight.id,
          personnelId,
        })),
      });

      return savedFlight;
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

// GET /flights
router.get("/", async (req, res, next) => {
  try {
    const pageValue = typeof req.query.page === "string" ? req.query.page : "1";
    const pageSizeValue =
      typeof req.query.pageSize === "string" ? req.query.pageSize : "10";

    const page = Number(pageValue);
    const pageSize = Number(pageSizeValue);

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > MAX_PAGE_SIZE
    ) {
      res.status(400).json({
        error: {
          code: "INVALID_PAGINATION",
          message: "Page must be positive and pageSize must be between 1 and 50.",
        },
      });
      return;
    }

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";

    const operation =
      typeof req.query.operation === "string"
        ? req.query.operation
        : "all";

    if (!["all", "active", "completed"].includes(operation)) {
      res.status(400).json({
        error: {
          code: "INVALID_OPERATION",
          message: "Operation must be all, active or completed.",
        },
      });
      return;
    }

    if (status && !VALID_STATUSES.includes(status)) {
      res.status(400).json({
        error: {
          code: "INVALID_STATUS",
          message: "The requested flight status is not supported.",
        },
      });
      return;
    }

    const filters: Prisma.FlightWhereInput[] = [];

    if (search) {
      filters.push({
        OR: [
          { flightNo: { contains: search, mode: "insensitive" } },
          { route: { contains: search, mode: "insensitive" } },
          {
            airline: {
              is: {
                name: { contains: search, mode: "insensitive" },
              },
            },
          },
        ],
      });
    }

    if (status) {
      filters.push({ status });
    }

    const dateFrom =
      typeof req.query.dateFrom === "string"
        ? parseDateOnly(req.query.dateFrom)
        : null;

    const dateTo =
      typeof req.query.dateTo === "string"
        ? parseDateOnly(req.query.dateTo)
        : null;

    if (req.query.dateFrom && !dateFrom) {
      res.status(400).json({
        error: {
          code: "INVALID_DATE_FROM",
          message: "dateFrom must use YYYY-MM-DD format.",
        },
      });
      return;
    }

    if (req.query.dateTo && !dateTo) {
      res.status(400).json({
        error: {
          code: "INVALID_DATE_TO",
          message: "dateTo must use YYYY-MM-DD format.",
        },
      });
      return;
    }

    if (dateFrom && dateTo && dateFrom > dateTo) {
      res.status(400).json({
        error: {
          code: "INVALID_DATE_RANGE",
          message: "dateFrom must not be later than dateTo.",
        },
      });
      return;
    }

    if (dateFrom || dateTo) {
      filters.push({
        departureDate: {
          ...(dateFrom ? { gte: dateFrom } : {}),
          ...(dateTo ? { lte: dateTo } : {}),
        },
      });
    }

    if (operation === "active") {
      filters.push({
        status: { notIn: TERMINAL_STATUSES },
      });
    } else if (operation === "completed") {
      filters.push({
        status: { in: TERMINAL_STATUSES },
      });
    }

    const where: Prisma.FlightWhereInput =
      filters.length > 0 ? { AND: filters } : {};

    const skip = (page - 1) * pageSize;

    const [total, flights] = await Promise.all([
      prisma.flight.count({ where }),
      prisma.flight.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [
          { departureDate: "asc" },
          { departureTime: "asc" },
        ],
        include: {
          airline: { select: { name: true, code: true } },
          originAirport: { select: { code: true, name: true } },
          destinationAirport: { select: { code: true, name: true } },
          pilot: { select: { id: true, name: true } },
          _count: { select: { crewAssignments: true } },
        },
      }),
    ]);

    // Global flight summary, independent of list filters and pagination.
    const [
      summaryTotalFlights,
      summaryOnTimeFlights,
      summaryDelayedCancelledFlights,
    ] = await Promise.all([
      prisma.flight.count(),
      prisma.flight.count({
        where: {
          status: { in: ["SCHEDULED", "ARRIVED"] },
        },
      }),
      prisma.flight.count({
        where: {
          status: { in: ["DELAYED", "CANCELLED"] },
        },
      }),
    ]);

    res.status(200).json({
      summary: {
        totalFlights: summaryTotalFlights,
        onTimeFlights: summaryOnTimeFlights,
        cancelledOrDelayedFlights: summaryDelayedCancelledFlights,
      },
      flights: flights.map((flight) => ({
        ...serializeFlight(flight),
        airlineName: flight.airline?.name ?? null,
        airlineCode: flight.airline?.code ?? null,
        originAirport: flight.originAirport,
        destinationAirport: flight.destinationAirport,
        pilot: flight.pilot,
        crewCount: flight._count.crewAssignments,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page * pageSize < total,
        hasPrevious: page > 1,
      },
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

// GET /flights/options
router.get("/options", async (_req, res, next) => {
  try {
    const [airlines, airports, pilots, cabinCrew, routeDurations] =
      await Promise.all([
        prisma.airline.findMany({
          orderBy: { name: "asc" },
          select: { id: true, code: true, name: true },
        }),

        prisma.airport.findMany({
          orderBy: { code: "asc" },
          select: {
            id: true,
            code: true,
            name: true,
            city: { select: { name: true } },
          },
        }),

        prisma.personnel.findMany({
          where: { role: "Pilot" },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            role: true,
            status: true,
            fatiguePoint: true,
            currentAirportId: true,
            currentLocation: true,
            currentAirport: { select: { code: true, name: true } },
          },
        }),

        prisma.personnel.findMany({
          where: { role: "Kabin Memuru" },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            role: true,
            status: true,
            fatiguePoint: true,
            currentAirportId: true,
            currentLocation: true,
            currentAirport: { select: { code: true, name: true } },
          },
        }),

        prisma.routeDuration.findMany({
          orderBy: { durationMinutes: "asc" },
          select: {
            originAirportId: true,
            destinationAirportId: true,
            durationMinutes: true,
          },
        }),
      ]);

    res.status(200).json({
      airlines,
      airports,
      pilots,
      cabinCrew,
      routeDurations,
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

// POST /flights/personnel-availability
router.post(
  "/personnel-availability",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      if (!isRecord(req.body)) {
        throw new FlightApiError(
          400,
          "INVALID_BODY",
          "A valid JSON object is required.",
        );
      }

      const originAirportId = readString(
        req.body,
        "originAirportId",
      );

      const destinationAirportId = readString(
        req.body,
        "destinationAirportId",
      );

      const departureDateValue = readString(
        req.body,
        "departureDate",
      );

      const departureTime = readString(
        req.body,
        "departureTime",
      );

      const excludeFlightId = readString(
        req.body,
        "excludeFlightId",
      );

      if (
        !originAirportId ||
        !destinationAirportId ||
        !departureDateValue ||
        !departureTime
      ) {
        throw new FlightApiError(
          400,
          "MISSING_FIELDS",
          "Origin, destination, departure date and time are required.",
        );
      }

      if (
        originAirportId.length > 20 ||
        destinationAirportId.length > 20 ||
        excludeFlightId.length > 20
      ) {
        throw new FlightApiError(
          400,
          "INVALID_FIELDS",
          "One or more fields are too long.",
        );
      }

      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(departureTime)) {
        throw new FlightApiError(
          400,
          "INVALID_DEPARTURE_TIME",
          "Departure time must use HH:MM format.",
        );
      }

      const departureDate = parseDateOnly(departureDateValue);

      if (!departureDate) {
        throw new FlightApiError(
          400,
          "INVALID_DEPARTURE_DATE",
          "Departure date must be a valid YYYY-MM-DD date.",
        );
      }

      const [origin, destination] = await Promise.all([
        prisma.airport.findUnique({
          where: { id: originAirportId },
          select: {
            id: true,
            code: true,
            cityId: true,
          },
        }),
        prisma.airport.findUnique({
          where: { id: destinationAirportId },
          select: {
            id: true,
            code: true,
            cityId: true,
          },
        }),
      ]);

      if (!origin || !destination) {
        throw new FlightApiError(
          422,
          "INVALID_REFERENCE",
          "The selected airport does not exist.",
        );
      }

      if (
        origin.id === destination.id ||
        origin.cityId === destination.cityId
      ) {
        throw new FlightApiError(
          400,
          "INVALID_ROUTE",
          "Origin and destination airports must be in different cities.",
        );
      }

      const routeDuration = await prisma.routeDuration.findUnique({
        where: {
          originAirportId_destinationAirportId: {
            originAirportId: origin.id,
            destinationAirportId: destination.id,
          },
        },
        select: {
          durationMinutes: true,
        },
      });

      if (!routeDuration) {
        throw new FlightApiError(
          422,
          "ROUTE_NOT_CONFIGURED",
          "No route duration is configured for the selected airport pair.",
        );
      }

      const personnel = await getPersonnelAvailability(prisma, {
        originAirportId: origin.id,
        originAirportCode: origin.code,
        departureDate,
        departureTime,
        routeDurationMinutes: routeDuration.durationMinutes,
        ...(excludeFlightId ? { excludeFlightId } : {}),
      });

      res.setHeader("Cache-Control", "no-store");

      res.status(200).json({
        pilots: personnel.filter(
          (person) => person.role === "Pilot",
        ),
        cabinCrew: personnel.filter(
          (person) => person.role === "Kabin Memuru",
        ),
      });
    } catch (error) {
      handleError(error, res, next);
    }
  },
);

// POST /flights/operations/run
// Runs the legacy flight-page initialization operations.
router.post(
  "/operations/run",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      if (!isRecord(req.body)) {
        throw new FlightApiError(
          400,
          "INVALID_BODY",
          "A valid JSON object is required.",
        );
      }

      const today = readString(req.body, "today");
      const currentMinutes = req.body.currentMinutes;

      if (
        !parseDateOnly(today) ||
        typeof currentMinutes !== "number" ||
        !Number.isInteger(currentMinutes) ||
        currentMinutes < 0 ||
        currentMinutes >= 1440
      ) {
        throw new FlightApiError(
          400,
          "INVALID_LOCAL_CLOCK",
          "A valid local date and current minute value are required.",
        );
      }

      const result = await runFlightOperations(
        new Date(),
        {},
        {
          today,
          currentMinutes,
        },
      );

      res.status(200).json(result);
    } catch (error) {
      handleError(error, res, next);
    }
  },
);

// GET /flights/:id
router.get("/:id", async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);

    const flight = await prisma.flight.findUnique({
      where: { id },
      include: {
        airline: { select: { id: true, code: true, name: true } },
        originAirport: { select: { id: true, code: true, name: true } },
        destinationAirport: { select: { id: true, code: true, name: true } },
        pilot: { select: { id: true, name: true, role: true } },
        crewAssignments: {
          orderBy: { assignedAt: "asc" },
          include: {
            personnel: {
              select: { id: true, name: true, role: true },
            },
          },
        },
      },
    });

    if (!flight) {
      res.status(404).json({
        error: { code: "FLIGHT_NOT_FOUND", message: "Flight not found." },
      });
      return;
    }

    res.status(200).json({
      ...serializeFlight(flight),
      airline: flight.airline,
      originAirport: flight.originAirport,
      destinationAirport: flight.destinationAirport,
      pilot: flight.pilot,
      crew: flight.crewAssignments.map((item) => item.personnel),
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

// POST /flights
router.post("/", requireTrustedOrigin, async (req, res, next) => {
  try {
    if (!req.auth) {
      throw new FlightApiError(
        401,
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
    }

    const input = parseFlightInput(req.body);

    const actor: FlightActor = {
      userId: req.auth.user.id,
      email: req.auth.user.email,
      role: req.auth.user.role,
      sessionId: req.auth.sessionId,
    };

    const flight = await saveFlight(input, actor);

    res.status(201).json({
      flight: serializeFlight(flight),
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

// POST /flights/:id/aircraft
// Assign an aircraft and create the flight seat inventory.
router.post(
  "/:id/aircraft",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      const flightId = getSingleRouteParam(req.params.id);

      if (!flightId || flightId.length > 20) {
        throw new FlightApiError(
          400,
          "INVALID_FLIGHT_ID",
          "A valid flight ID is required.",
        );
      }

      if (!isRecord(req.body)) {
        throw new FlightApiError(
          400,
          "INVALID_BODY",
          "A valid JSON object is required.",
        );
      }

      const aircraftId = readString(req.body, "aircraftId");

      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          aircraftId,
        )
      ) {
        throw new FlightApiError(
          400,
          "INVALID_AIRCRAFT_ID",
          "A valid aircraft ID is required.",
        );
      }

      const result = await prisma.$transaction(
        async (tx) => {
          // Serialize concurrent assignment and flight update requests.
          const lockedFlights = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "Flight"
            WHERE "id" = ${flightId}
            FOR UPDATE
          `;

          if (lockedFlights.length === 0) {
            throw new FlightApiError(
              404,
              "FLIGHT_NOT_FOUND",
              "Flight not found.",
            );
          }

          const flight = await tx.flight.findUnique({
            where: { id: flightId },
            select: {
              id: true,
              status: true,
              departureDate: true,
              departureTime: true,
              originAirportId: true,
              destinationAirportId: true,
            },
          });

          if (!flight) {
            throw new FlightApiError(
              404,
              "FLIGHT_NOT_FOUND",
              "Flight not found.",
            );
          }

          if (!isEditable(flight)) {
            throw new FlightApiError(
              409,
              "FLIGHT_LOCKED",
              "Only future scheduled or delayed flights can receive an aircraft.",
            );
          }

          if (
            !flight.originAirportId ||
            !flight.destinationAirportId
          ) {
            throw new FlightApiError(
              422,
              "INVALID_FLIGHT_ROUTE",
              "The flight must have valid origin and destination airports.",
            );
          }

          const existingAssignment =
            await tx.flightAircraft.findUnique({
              where: { flightId },
              select: {
                aircraftId: true,
              },
            });

          if (existingAssignment) {
            throw new FlightApiError(
              409,
              "AIRCRAFT_ALREADY_ASSIGNED",
              "This flight already has an assigned aircraft.",
            );
          }

          const aircraft = await tx.aircraft.findUnique({
            where: { id: aircraftId },
            select: {
              id: true,
              registration: true,
              seats: {
                select: {
                  id: true,
                  seatNumber: true,
                },
                orderBy: {
                  seatNumber: "asc",
                },
              },
            },
          });

          if (!aircraft) {
            throw new AircraftScheduleError(
              404,
              "AIRCRAFT_NOT_FOUND",
              "Aircraft not found.",
            );
          }

          if (aircraft.seats.length === 0) {
            throw new FlightApiError(
              409,
              "AIRCRAFT_SEAT_PLAN_REQUIRED",
              "The aircraft must have a seat plan before assignment.",
            );
          }

          await validateAircraftSchedule(tx, aircraftId, {
            id: flight.id,
            departureDate: flight.departureDate,
            departureTime: flight.departureTime,
            originAirportId: flight.originAirportId,
            destinationAirportId: flight.destinationAirportId,
            status: flight.status,
          });

          await tx.flightAircraft.create({
            data: {
              flightId,
              aircraftId,
            },
          });

          await tx.flightSeat.createMany({
            data: aircraft.seats.map((seat) => ({
              flightId,
              aircraftSeatId: seat.id,
            })),
          });

          return {
            flightId,
            aircraftId,
            registration: aircraft.registration,
            seatCount: aircraft.seats.length,
          };
        },
        {
          isolationLevel: "Serializable",
        },
      );

      res.setHeader("Cache-Control", "no-store");

      return res.status(201).json({
        assignment: result,
      });
    } catch (error) {
      if (error instanceof AircraftScheduleError) {
        return res.status(error.status).json({
          error: {
            code: error.code,
            message: error.message,
          },
        });
      }

      if (isPrismaCode(error, "P2002")) {
        return res.status(409).json({
          error: {
            code: "AIRCRAFT_ASSIGNMENT_CONFLICT",
            message: "The flight or aircraft assignment conflicts with another operation.",
          },
        });
      }

      if (isPrismaCode(error, "P2034")) {
        return res.status(409).json({
          error: {
            code: "AIRCRAFT_ASSIGNMENT_CONFLICT",
            message: "The aircraft schedule changed concurrently. Please retry.",
          },
        });
      }

      handleError(error, res, next);
    }
  },
);

// GET /flights/:id/fares
// Retrieve the fare table for a flight.
router.get("/:id/fares", async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);

    if (!id || id.length > 20) {
      throw new FlightApiError(
        400,
        "INVALID_FLIGHT_ID",
        "A valid flight ID is required.",
      );
    }

    const flight = await prisma.flight.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!flight) {
      throw new FlightApiError(
        404,
        "FLIGHT_NOT_FOUND",
        "Flight not found.",
      );
    }

    const fares = await prisma.flightFare.findMany({
      where: { flightId: id },
      orderBy: { cabinClass: "asc" },
      select: {
        id: true,
        cabinClass: true,
        adultPrice: true,
        childPrice: true,
        infantPrice: true,
        currency: true,
      },
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      flightId: id,
      fares,
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

// PUT /flights/:id/fares
// Replace the fare table for a future flight.
router.put(
  "/:id/fares",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      const id = getSingleRouteParam(req.params.id);

      if (!id || id.length > 20) {
        throw new FlightApiError(
          400,
          "INVALID_FLIGHT_ID",
          "A valid flight ID is required.",
        );
      }

      const input = parseFlightFareInput(req.body);

      const fares = await prisma.$transaction(
        async (tx) => {
          // Serialize fare changes with booking creation.
          await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "Flight"
            WHERE "id" = ${id}
            FOR UPDATE
          `;

          const flight = await tx.flight.findUnique({
            where: { id },
            select: {
              id: true,
              status: true,
              departureDate: true,
              departureTime: true,
            },
          });

          if (!flight) {
            throw new FlightApiError(
              404,
              "FLIGHT_NOT_FOUND",
              "Flight not found.",
            );
          }

          if (!isEditable(flight)) {
            throw new FlightApiError(
              409,
              "FLIGHT_LOCKED",
              "Fares can only be changed for future scheduled or delayed flights.",
            );
          }

          // Preserve prices for confirmed bookings and active pending bookings.
          const now = new Date();

          const activeBooking = await tx.booking.findFirst({
            where: {
              flights: {
                some: {
                  flightId: id,
                },
              },
              OR: [
                {
                  status: "CONFIRMED",
                },
                {
                  status: "PENDING",
                  OR: [
                    { expiresAt: null },
                    { expiresAt: { gt: now } },
                  ],
                },
              ],
            },
            select: {
              id: true,
            },
          });

          if (activeBooking) {
            throw new FlightApiError(
              409,
              "FLIGHT_HAS_ACTIVE_BOOKINGS",
              "Fares cannot be changed while active bookings exist for this flight.",
            );
          }

          await tx.flightFare.deleteMany({
            where: {
              flightId: id,
            },
          });

          await tx.flightFare.createMany({
            data: input.fares.map((fare) => ({
              flightId: id,
              cabinClass: fare.cabinClass,
              adultPrice: fare.adultPrice,
              childPrice: fare.childPrice,
              infantPrice: fare.infantPrice,
              currency: input.currency,
            })),
          });

          return tx.flightFare.findMany({
            where: {
              flightId: id,
            },
            orderBy: {
              cabinClass: "asc",
            },
            select: {
              id: true,
              cabinClass: true,
              adultPrice: true,
              childPrice: true,
              infantPrice: true,
              currency: true,
            },
          });
        },
        {
          isolationLevel: "Serializable",
        },
      );

      res.setHeader("Cache-Control", "no-store");

      return res.status(200).json({
        flightId: id,
        fares,
      });
    } catch (error) {
      handleError(error, res, next);
    }
  },
);

// PUT /flights/:id
router.put("/:id", requireTrustedOrigin, async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);

    if (!id || id.length > 20) {
      throw new FlightApiError(400, "INVALID_FLIGHT_ID", "Invalid flight ID.");
    }

if (!req.auth) {
  throw new FlightApiError(
    401,
    "UNAUTHENTICATED",
    "Authentication is required.",
  );
}

const input = parseFlightInput(req.body);

const actor: FlightActor = {
  userId: req.auth.user.id,
  email: req.auth.user.email,
  role: req.auth.user.role,
  sessionId: req.auth.sessionId,
};

const flight = await saveFlight(input, actor, id);

    res.status(200).json({
      flight: serializeFlight(flight),
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

// DELETE /flights/:id
router.delete("/:id", requireTrustedOrigin, async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);

    if (!id || id.length > 20) {
      throw new FlightApiError(
        400,
        "INVALID_FLIGHT_ID",
        "A valid flight ID is required.",
      );
    }

    await prisma.$transaction(
      async (tx) => {
        const flight = await tx.flight.findUnique({
          where: { id },
          select: {
            id: true,
            status: true,
            departureDate: true,
            departureTime: true,
          },
        });

        if (!flight) {
          throw new FlightApiError(
            404,
            "FLIGHT_NOT_FOUND",
            "Flight not found.",
          );
        }

        if (!isEditable(flight)) {
          throw new FlightApiError(
            409,
            "FLIGHT_LOCKED",
            "This flight can no longer be deleted.",
          );
        }

        await tx.flight.delete({
          where: { id },
        });
      },
      {
        isolationLevel: "Serializable",
      },
    );

    res.status(204).send();
  } catch (error) {
    handleError(error, res, next);
  }
});

// PATCH /flights/:id/status
router.patch("/:id/status", requireTrustedOrigin, async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);
    const status =
      isRecord(req.body) && typeof req.body.status === "string"
        ? req.body.status
        : "";

    if (!id || id.length > 20 || !VALID_STATUSES.includes(status)) {
      throw new FlightApiError(
        400,
        "INVALID_STATUS",
        "A valid flight ID and status are required.",
      );
    }

    const updated = await prisma.$transaction(
      async (tx) => {
        const flight = await tx.flight.findUnique({
          where: { id },
          include: {
            destinationAirport: {
              select: {
                id: true,
                code: true,
              },
            },
            crewAssignments: {
              select: {
                personnelId: true,
              },
            },
          },
        });

        if (!flight) {
          throw new FlightApiError(
            404,
            "FLIGHT_NOT_FOUND",
            "Flight not found.",
          );
        }

        const transitions: Record<string, string[]> = {
          SCHEDULED: ["DELAYED", "BOARDING", "CANCELLED"],
          DELAYED: ["SCHEDULED", "BOARDING", "CANCELLED"],
          BOARDING: ["DEPARTED"],
          DEPARTED: ["ARRIVED"],
        };

        if (!(transitions[flight.status] ?? []).includes(status)) {
          throw new FlightApiError(
            409,
            "INVALID_STATUS_TRANSITION",
            `Flight status cannot change from ${flight.status} to ${status}.`,
          );
        }

        if (status === "ARRIVED") {
          if (!flight.destinationAirport || !flight.destinationAirportId) {
            throw new FlightApiError(
              422,
              "INVALID_REFERENCE",
              "The flight destination airport is not available.",
            );
          }

          const personnelIds = [
            ...new Set(
              [
                flight.pilotId,
                ...flight.crewAssignments.map((item) => item.personnelId),
              ].filter(
                (personnelId): personnelId is string =>
                  typeof personnelId === "string" && personnelId.length > 0,
              ),
            ),
          ];

          if (personnelIds.length === 0) {
            throw new FlightApiError(
              422,
              "INVALID_PERSONNEL",
              "The flight has no assigned personnel.",
            );
          }

          const personnel = await tx.personnel.findMany({
            where: {
              id: {
                in: personnelIds,
              },
            },
            select: {
              id: true,
              fatiguePoint: true,
              dailyFlightHours: true,
            },
          });

          if (personnel.length !== personnelIds.length) {
            throw new FlightApiError(
              422,
              "INVALID_PERSONNEL",
              "One or more assigned personnel records could not be found.",
            );
          }

          const routeDuration = flight.originAirportId
            ? await tx.routeDuration.findUnique({
                where: {
                  originAirportId_destinationAirportId: {
                    originAirportId: flight.originAirportId,
                    destinationAirportId: flight.destinationAirportId,
                  },
                },
              })
            : null;

          const aircraftAssignment = await tx.flightAircraft.findUnique({
            where: {
              flightId: flight.id,
            },
            select: {
              aircraftId: true,
            },
          });

          await applyFlightArrivalOperations(tx, {
            destinationAirportId: flight.destinationAirportId,
            destinationAirportCode: flight.destinationAirport.code,
            departureTime: flight.departureTime,
            routeDurationMinutes: routeDuration?.durationMinutes ?? 120,
            personnel,
            aircraftId: aircraftAssignment?.aircraftId ?? null,
            arrivalTime: new Date(),
          });
        }

        return tx.flight.update({
          where: { id },
          data: {
            status,
            ...(status === "DEPARTED"
              ? { actualDepartureAt: new Date() }
              : {}),
          },
        });
      },
      {
        isolationLevel: "Serializable",
      },
    );

    res.status(200).json({
      flight: serializeFlight(updated),
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

export default router;
