import { Router, type NextFunction, type Response } from "express";

import { prisma } from "../lib/prisma.js";

const router = Router();

const BOOKABLE_FLIGHT_STATUSES = ["SCHEDULED", "DELAYED"];

class PassengerApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PassengerApiError";
  }
}

function readQueryString(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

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
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return Number.NaN;
  }

  const dateOnly = date.toISOString().slice(0, 10);

  return new Date(`${dateOnly}T${time}:00.000Z`).getTime();
}

function handleError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof PassengerApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
    return;
  }

  next(error);
}

router.get("/options", async (_req, res, next) => {
  try {
    const airports = await prisma.airport.findMany({
      orderBy: {
        code: "asc",
      },
      select: {
        id: true,
        code: true,
        name: true,
        city: {
          select: {
            id: true,
            name: true,
            country: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    res.status(200).json({ airports });
  } catch (error) {
    handleError(error, res, next);
  }
});

async function findPassengerFlights(
  originAirportId: string,
  destinationAirportId: string,
  departureDate: Date,
  durationMinutes: number | null,
) {
  const flights = await prisma.flight.findMany({
    where: {
      originAirportId,
      destinationAirportId,
      departureDate,
      status: {
        in: BOOKABLE_FLIGHT_STATUSES,
      },
    },
    orderBy: [
      { departureTime: "asc" },
      { flightNo: "asc" },
    ],
    select: {
      id: true,
      flightNo: true,
      route: true,
      departureDate: true,
      departureTime: true,
      status: true,
      airline: {
        select: {
          name: true,
          code: true,
        },
      },
      originAirport: {
        select: {
          id: true,
          code: true,
          name: true,
          city: {
            select: {
              name: true,
            },
          },
        },
      },
      destinationAirport: {
        select: {
          id: true,
          code: true,
          name: true,
          city: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  const now = Date.now();

  return flights
    .filter((flight) => departureTimestamp(
      flight.departureDate,
      flight.departureTime,
    ) > now)
    .map((flight) => ({
      ...flight,
      departureDate: flight.departureDate.toISOString().slice(0, 10),
      durationMinutes,
    }));
}

router.get("/flights", async (req, res, next) => {
  try {
    const originAirportId = readQueryString(req.query.originAirportId);
    const destinationAirportId = readQueryString(
      req.query.destinationAirportId,
    );
    const departureDateValue = readQueryString(req.query.departureDate);

    if (!originAirportId || !destinationAirportId || !departureDateValue) {
      throw new PassengerApiError(
        400,
        "MISSING_SEARCH_FIELDS",
        "Origin, destination and departure date are required.",
      );
    }

    if (
      originAirportId.length > 20 ||
      destinationAirportId.length > 20 ||
      originAirportId === destinationAirportId
    ) {
      throw new PassengerApiError(
        400,
        "INVALID_ROUTE",
        "A valid origin and a different destination airport are required.",
      );
    }

    const departureDate = parseDateOnly(departureDateValue);

    if (!departureDate) {
      throw new PassengerApiError(
        400,
        "INVALID_DEPARTURE_DATE",
        "Departure date must use YYYY-MM-DD format.",
      );
    }

    const today = new Date().toISOString().slice(0, 10);

    if (departureDateValue < today) {
      throw new PassengerApiError(
        400,
        "PAST_DEPARTURE_DATE",
        "Departure date cannot be in the past.",
      );
    }

    let returnDate: Date | null = null;

    if (req.query.returnDate !== undefined) {
      const returnDateValue = readQueryString(req.query.returnDate);

      if (!returnDateValue) {
        throw new PassengerApiError(
          400,
          "INVALID_RETURN_DATE",
          "Return date must use YYYY-MM-DD format.",
        );
      }

      returnDate = parseDateOnly(returnDateValue);

      if (!returnDate || returnDateValue < departureDateValue) {
        throw new PassengerApiError(
          400,
          "INVALID_RETURN_DATE",
          "Return date must be valid and cannot be before departure date.",
        );
      }
    }

    const airports = await prisma.airport.findMany({
      where: {
        id: {
          in: [originAirportId, destinationAirportId],
        },
      },
      select: {
        id: true,
        cityId: true,
      },
    });

    if (airports.length !== 2) {
      throw new PassengerApiError(
        404,
        "AIRPORT_NOT_FOUND",
        "One or both selected airports could not be found.",
      );
    }

    const originAirport = airports.find(
      (airport) => airport.id === originAirportId,
    );

    const destinationAirport = airports.find(
      (airport) => airport.id === destinationAirportId,
    );

    if (
      !originAirport ||
      !destinationAirport ||
      originAirport.cityId === destinationAirport.cityId
    ) {
      throw new PassengerApiError(
        400,
        "INVALID_ROUTE",
        "Origin and destination must be in different cities.",
      );
    }

    const [
      outboundRoute,
      outboundFlights,
      returnRoute,
      returnFlights,
    ] = await Promise.all([
      prisma.routeDuration.findUnique({
        where: {
          originAirportId_destinationAirportId: {
            originAirportId,
            destinationAirportId,
          },
        },
        select: {
          durationMinutes: true,
        },
      }),

      findPassengerFlights(
        originAirportId,
        destinationAirportId,
        departureDate,
        null,
      ),

      returnDate
        ? prisma.routeDuration.findUnique({
            where: {
              originAirportId_destinationAirportId: {
                originAirportId: destinationAirportId,
                destinationAirportId: originAirportId,
              },
            },
            select: {
              durationMinutes: true,
            },
          })
        : Promise.resolve(null),

      returnDate
        ? findPassengerFlights(
            destinationAirportId,
            originAirportId,
            returnDate,
            null,
          )
        : Promise.resolve([]),
    ]);

    const outboundResults = outboundFlights.map((flight) => ({
      ...flight,
      durationMinutes: outboundRoute?.durationMinutes ?? null,
    }));

    const returnResults = returnFlights.map((flight) => ({
      ...flight,
      durationMinutes: returnRoute?.durationMinutes ?? null,
    }));

    res.status(200).json({
      outboundFlights: outboundResults,
      returnFlights: returnResults,
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

export default router;