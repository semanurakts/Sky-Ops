
import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";

const router = Router();

const CABIN_CLASSES = ["ECONOMY", "BUSINESS", "FIRST"] as const;
type CabinClass = (typeof CABIN_CLASSES)[number];

const MAX_SEAT_COUNT = 1000;

interface AircraftSeatInput {
  seatNumber: string;
  rowNumber: number;
  columnLetter: string;
  cabinClass: CabinClass;
  isExitRow: boolean;
  isExtraLegroom: boolean;
}

class AircraftApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AircraftApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

function getSingleRouteParam(
  value: string | string[] | undefined,
): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;

  return typeof candidate === "string" ? candidate : null;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function parseSeatPlan(value: unknown): AircraftSeatInput[] {
  if (!isRecord(value) || !Array.isArray(value.seats)) {
    throw new AircraftApiError(
      400,
      "INVALID_SEAT_PLAN",
      "A seat array is required.",
    );
  }

  if (
    value.seats.length === 0 ||
    value.seats.length > MAX_SEAT_COUNT
  ) {
    throw new AircraftApiError(
      400,
      "INVALID_SEAT_COUNT",
      `Seat count must be between 1 and ${MAX_SEAT_COUNT}.`,
    );
  }

  const seatNumbers = new Set<string>();
  const seatPositions = new Set<string>();

  return value.seats.map((item): AircraftSeatInput => {
    if (!isRecord(item)) {
      throw new AircraftApiError(
        400,
        "INVALID_SEAT",
        "Every seat must be a valid object.",
      );
    }

    const rowNumber = item.rowNumber;

    const columnLetter =
      typeof item.columnLetter === "string"
        ? item.columnLetter.trim().toUpperCase()
        : "";

    const seatNumber =
      typeof item.seatNumber === "string"
        ? item.seatNumber.trim().toUpperCase()
        : "";

    const cabinClass = item.cabinClass;

    const isExitRow =
      item.isExitRow === undefined ? false : item.isExitRow;

    const isExtraLegroom =
      item.isExtraLegroom === undefined
        ? false
        : item.isExtraLegroom;

    if (
      typeof rowNumber !== "number" ||
      !Number.isInteger(rowNumber) ||
      rowNumber < 1 ||
      rowNumber > 999
    ) {
      throw new AircraftApiError(
        400,
        "INVALID_ROW_NUMBER",
        "Row number must be an integer between 1 and 999.",
      );
    }

    if (!/^[A-Z]{1,2}$/.test(columnLetter)) {
      throw new AircraftApiError(
        400,
        "INVALID_COLUMN",
        "Column letter must contain one or two letters.",
      );
    }

    if (
      !/^\d{1,3}[A-Z]{1,2}$/.test(seatNumber) ||
      seatNumber !== `${rowNumber}${columnLetter}`
    ) {
      throw new AircraftApiError(
        400,
        "INVALID_SEAT_NUMBER",
        "Seat number must match its row and column, for example 12A.",
      );
    }

    if (
      typeof cabinClass !== "string" ||
      !CABIN_CLASSES.includes(cabinClass as CabinClass)
    ) {
      throw new AircraftApiError(
        400,
        "INVALID_CABIN_CLASS",
        "Cabin class must be ECONOMY, BUSINESS or FIRST.",
      );
    }

    if (
      typeof isExitRow !== "boolean" ||
      typeof isExtraLegroom !== "boolean"
    ) {
      throw new AircraftApiError(
        400,
        "INVALID_SEAT_ATTRIBUTES",
        "Seat attributes must be boolean values.",
      );
    }

    const position = `${rowNumber}-${columnLetter}`;

    if (seatNumbers.has(seatNumber) || seatPositions.has(position)) {
      throw new AircraftApiError(
        400,
        "DUPLICATE_SEAT",
        "Seat numbers and positions must be unique.",
      );
    }

    seatNumbers.add(seatNumber);
    seatPositions.add(position);

    return {
      seatNumber,
      rowNumber,
      columnLetter,
      cabinClass: cabinClass as CabinClass,
      isExitRow,
      isExtraLegroom,
    };
  });
}

// GET /admin/aircraft
// List aircraft. SYSTEM_ADMIN and OPERATIONS_ADMIN access is enforced in app.ts.
router.get("/", async (_req, res, next) => {
  try {
    const aircraft = await prisma.aircraft.findMany({
      orderBy: {
        registration: "asc",
      },
      select: {
        id: true,
        registration: true,
        manufacturer: true,
        model: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
currentAirport: {
  select: {
    id: true,
    code: true,
    name: true,
  },
},
        _count: {
          select: {
            seats: true,
            flightAssignments: true,
          },
        },
      },
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ aircraft });
  } catch (error) {
    next(error);
  }
});

// POST /admin/aircraft
// Create an aircraft. SYSTEM_ADMIN and OPERATIONS_ADMIN access is enforced in app.ts.
router.post("/", requireTrustedOrigin, async (req, res, next) => {
  try {
    if (!isRecord(req.body)) {
      return res.status(400).json({
        error: {
          code: "INVALID_BODY",
          message: "A valid JSON object is required.",
        },
      });
    }

    const registration =
      typeof req.body.registration === "string"
        ? req.body.registration.trim().toUpperCase()
        : "";

    const manufacturer =
      typeof req.body.manufacturer === "string"
        ? req.body.manufacturer.trim()
        : "";

    const model =
      typeof req.body.model === "string"
        ? req.body.model.trim()
        : "";

const currentAirportId =
  typeof req.body.currentAirportId === "string"
    ? req.body.currentAirportId.trim()
    : "";

    if (!registration || !manufacturer || !model || !currentAirportId) {
      return res.status(400).json({
        error: {
          code: "MISSING_FIELDS",
          message:
            "Registration, manufacturer and model are required.",
        },
      });
    }

    if (
      registration.length > 20 ||
      manufacturer.length > 80 ||
      currentAirportId.length > 20 ||
      model.length > 80
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_FIELDS",
          message: "One or more fields exceed the allowed length.",
        },
      });
    }

const currentAirport = await prisma.airport.findUnique({
  where: {
    id: currentAirportId,
  },
  select: {
    id: true,
    code: true,
    name: true,
  },
});

if (!currentAirport) {
  return res.status(422).json({
    error: {
      code: "INVALID_CURRENT_AIRPORT",
      message: "The selected current airport does not exist.",
    },
  });
}

    const aircraft = await prisma.aircraft.create({
data: {
  registration,
  manufacturer,
  model,
  currentAirportId,
},
      select: {
        id: true,
        registration: true,
        manufacturer: true,
        model: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
currentAirport: {
  select: {
    id: true,
    code: true,
    name: true,
  },
},
      },
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(201).json({ aircraft });
  } catch (error) {
    if (hasPrismaCode(error, "P2002")) {
      return res.status(409).json({
        error: {
          code: "AIRCRAFT_ALREADY_EXISTS",
          message: "An aircraft with this registration already exists.",
        },
      });
    }

    next(error);
  }
});

// GET /admin/aircraft/:id/seats
// Retrieve an aircraft seat plan.
router.get("/:id/seats", async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);

    if (!id || !isUuid(id)) {
      return res.status(400).json({
        error: {
          code: "INVALID_AIRCRAFT_ID",
          message: "A valid aircraft ID is required.",
        },
      });
    }

    const aircraft = await prisma.aircraft.findUnique({
      where: { id },
      select: {
        id: true,
        registration: true,
        manufacturer: true,
        model: true,
        seats: {
          orderBy: [
            { rowNumber: "asc" },
            { columnLetter: "asc" },
          ],
          select: {
            id: true,
            seatNumber: true,
            rowNumber: true,
            columnLetter: true,
            cabinClass: true,
            isExitRow: true,
            isExtraLegroom: true,
          },
        },
      },
    });

    if (!aircraft) {
      return res.status(404).json({
        error: {
          code: "AIRCRAFT_NOT_FOUND",
          message: "Aircraft not found.",
        },
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ aircraft });
  } catch (error) {
    next(error);
  }
});

// PUT /admin/aircraft/:id/seats
// Replace the complete seat plan.
// Changes are blocked after an aircraft has been assigned to a flight.
router.put(
  "/:id/seats",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      const id = getSingleRouteParam(req.params.id);

      if (!id || !isUuid(id)) {
        throw new AircraftApiError(
          400,
          "INVALID_AIRCRAFT_ID",
          "A valid aircraft ID is required.",
        );
      }

      const seats = parseSeatPlan(req.body);

      const aircraft = await prisma.$transaction(
        async (tx) => {
          const existingAircraft = await tx.aircraft.findUnique({
            where: { id },
            select: { id: true },
          });

          if (!existingAircraft) {
            throw new AircraftApiError(
              404,
              "AIRCRAFT_NOT_FOUND",
              "Aircraft not found.",
            );
          }

          const assignmentCount = await tx.flightAircraft.count({
            where: {
              aircraftId: id,
            },
          });

          const flightSeatCount = await tx.flightSeat.count({
            where: {
              aircraftSeat: {
                is: {
                  aircraftId: id,
                },
              },
            },
          });

          if (assignmentCount > 0 || flightSeatCount > 0) {
            throw new AircraftApiError(
              409,
              "AIRCRAFT_SEAT_PLAN_LOCKED",
              "The seat plan cannot be changed after the aircraft has been assigned to a flight.",
            );
          }

          await tx.aircraftSeat.deleteMany({
            where: {
              aircraftId: id,
            },
          });

          await tx.aircraftSeat.createMany({
            data: seats.map((seat) => ({
              aircraftId: id,
              ...seat,
            })),
          });

          return tx.aircraft.findUnique({
            where: { id },
            select: {
              id: true,
              registration: true,
              manufacturer: true,
              model: true,
              seats: {
                orderBy: [
                  { rowNumber: "asc" },
                  { columnLetter: "asc" },
                ],
                select: {
                  id: true,
                  seatNumber: true,
                  rowNumber: true,
                  columnLetter: true,
                  cabinClass: true,
                  isExitRow: true,
                  isExtraLegroom: true,
                },
              },
            },
          });
        },
        {
          isolationLevel: "Serializable",
        },
      );

      res.setHeader("Cache-Control", "no-store");

      return res.status(200).json({ aircraft });
    } catch (error) {
      if (error instanceof AircraftApiError) {
        return res.status(error.status).json({
          error: {
            code: error.code,
            message: error.message,
          },
        });
      }

      if (hasPrismaCode(error, "P2002")) {
        return res.status(409).json({
          error: {
            code: "DUPLICATE_SEAT",
            message: "Seat numbers must be unique.",
          },
        });
      }

      if (hasPrismaCode(error, "P2034")) {
        return res.status(409).json({
          error: {
            code: "AIRCRAFT_UPDATE_CONFLICT",
            message: "The aircraft was modified concurrently. Please retry.",
          },
        });
      }

      next(error);
    }
  },
);

export default router;