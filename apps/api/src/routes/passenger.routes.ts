import { randomUUID } from "node:crypto";
import { Router, type NextFunction, type Response } from "express";

import { prisma } from "../lib/prisma.js";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";
import { getSystemConfigurationValue } from "../services/system-configuration.service.js";

const router = Router();

const BOOKABLE_FLIGHT_STATUSES = ["SCHEDULED", "DELAYED"];

const PASSENGER_TYPES = ["ADULT", "CHILD", "INFANT"] as const;
const CABIN_CLASSES = ["ECONOMY", "BUSINESS", "FIRST"] as const;
const BOOKING_LEG_TYPES = ["OUTBOUND", "RETURN"] as const;

type PassengerType = (typeof PASSENGER_TYPES)[number];
type CabinClass = (typeof CABIN_CLASSES)[number];
type BookingLegType = (typeof BOOKING_LEG_TYPES)[number];

interface HoldPassengerInput {
  type: PassengerType;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
}

interface HoldSeatSelectionInput {
  passengerIndex: number;
  flightSeatId: string;
}

interface HoldFlightInput {
  flightId: string;
  legType: BookingLegType;
  cabinClass: CabinClass;
  seats: HoldSeatSelectionInput[];
}

interface HoldBookingInput {
  contactEmail: string;
  contactPhone: string | null;
  passengers: HoldPassengerInput[];
  flights: HoldFlightInput[];
}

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHoldBookingInput(
  value: unknown,
  maxPassengers: number,
): HoldBookingInput {
  if (!isRecord(value)) {
    throw new PassengerApiError(
      400,
      "INVALID_BOOKING_BODY",
      "A valid booking request body is required.",
    );
  }

  const contactEmail =
    typeof value.contactEmail === "string"
      ? value.contactEmail.trim().toLowerCase()
      : "";

  const contactPhone =
    value.contactPhone === undefined || value.contactPhone === null
      ? null
      : typeof value.contactPhone === "string"
        ? value.contactPhone.trim()
        : "";

  if (
    contactEmail.length === 0 ||
    contactEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)
  ) {
    throw new PassengerApiError(
      400,
      "INVALID_CONTACT_EMAIL",
      "A valid contact email is required.",
    );
  }

  if (contactPhone !== null && (contactPhone.length === 0 || contactPhone.length > 30)) {
    throw new PassengerApiError(
      400,
      "INVALID_CONTACT_PHONE",
      "Contact phone must contain between 1 and 30 characters.",
    );
  }

  if (
    !Array.isArray(value.passengers) ||
    value.passengers.length === 0 ||
    value.passengers.length > maxPassengers
  ) {
    throw new PassengerApiError(
      400,
      "INVALID_PASSENGERS",
      `A booking must contain between 1 and ${maxPassengers} passengers.`,
    );
  }

  const passengers: HoldPassengerInput[] = value.passengers.map(
    (item, index) => {
      if (!isRecord(item)) {
        throw new PassengerApiError(
          400,
          "INVALID_PASSENGER",
          `Passenger ${index + 1} is invalid.`,
        );
      }

      const type = item.type;
      const firstName =
        typeof item.firstName === "string" ? item.firstName.trim() : "";
      const lastName =
        typeof item.lastName === "string" ? item.lastName.trim() : "";
      const dateOfBirth =
        typeof item.dateOfBirth === "string" ? item.dateOfBirth : "";

      if (
        typeof type !== "string" ||
        !PASSENGER_TYPES.includes(type as PassengerType) ||
        firstName.length === 0 ||
        firstName.length > 80 ||
        lastName.length === 0 ||
        lastName.length > 80 ||
        !parseDateOnly(dateOfBirth)
      ) {
        throw new PassengerApiError(
          400,
          "INVALID_PASSENGER",
          `Passenger ${index + 1} has invalid details.`,
        );
      }

      return {
        type: type as PassengerType,
        firstName,
        lastName,
        dateOfBirth,
      };
    },
  );

  if (
    !Array.isArray(value.flights) ||
    value.flights.length < 1 ||
    value.flights.length > 2
  ) {
    throw new PassengerApiError(
      400,
      "INVALID_BOOKING_FLIGHTS",
      "A booking must contain one outbound flight and an optional return flight.",
    );
  }

  const flights: HoldFlightInput[] = value.flights.map((item) => {
    if (!isRecord(item)) {
      throw new PassengerApiError(
        400,
        "INVALID_BOOKING_FLIGHT",
        "A booking flight entry is invalid.",
      );
    }

    const flightId =
      typeof item.flightId === "string" ? item.flightId.trim() : "";
    const legType = item.legType;
    const cabinClass = item.cabinClass;

    if (
      flightId.length === 0 ||
      flightId.length > 20 ||
      typeof legType !== "string" ||
      !BOOKING_LEG_TYPES.includes(legType as BookingLegType) ||
      typeof cabinClass !== "string" ||
      !CABIN_CLASSES.includes(cabinClass as CabinClass) ||
      !Array.isArray(item.seats)
    ) {
      throw new PassengerApiError(
        400,
        "INVALID_BOOKING_FLIGHT",
        "A booking flight entry contains invalid details.",
      );
    }

    const seats: HoldSeatSelectionInput[] = item.seats.map((seat) => {
      if (!isRecord(seat)) {
        throw new PassengerApiError(
          400,
          "INVALID_SEAT_SELECTION",
          "A seat selection is invalid.",
        );
      }

      const passengerIndex = seat.passengerIndex;
      const flightSeatId =
        typeof seat.flightSeatId === "string"
          ? seat.flightSeatId.trim()
          : "";

      if (
        !Number.isInteger(passengerIndex) ||
        (passengerIndex as number) < 0 ||
        (passengerIndex as number) >= passengers.length ||
        flightSeatId.length === 0
      ) {
        throw new PassengerApiError(
          400,
          "INVALID_SEAT_SELECTION",
          "A seat selection must reference a valid passenger and flight seat.",
        );
      }

      return {
        passengerIndex: passengerIndex as number,
        flightSeatId,
      };
    });

    return {
      flightId,
      legType: legType as BookingLegType,
      cabinClass: cabinClass as CabinClass,
      seats,
    };
  });

  const legTypes = flights.map((flight) => flight.legType);

  if (
    legTypes.filter((leg) => leg === "OUTBOUND").length !== 1 ||
    legTypes.length !== new Set(legTypes).size
  ) {
    throw new PassengerApiError(
      400,
      "INVALID_BOOKING_LEGS",
      "A booking must contain exactly one outbound leg and at most one return leg.",
    );
  }

  const flightIds = flights.map((flight) => flight.flightId);

  if (flightIds.length !== new Set(flightIds).size) {
    throw new PassengerApiError(
      400,
      "DUPLICATE_BOOKING_FLIGHT",
      "A flight cannot appear more than once in a booking.",
    );
  }

  const allSelectedSeats = flights.flatMap((flight) => flight.seats);
  const selectedSeatIds = allSelectedSeats.map((seat) => seat.flightSeatId);

  if (selectedSeatIds.length !== new Set(selectedSeatIds).size) {
    throw new PassengerApiError(
      400,
      "DUPLICATE_SEAT_SELECTION",
      "The same seat cannot be selected more than once.",
    );
  }

  for (const flight of flights) {
    const passengerIndexes = flight.seats.map(
      (seat) => seat.passengerIndex,
    );

    if (passengerIndexes.length !== new Set(passengerIndexes).size) {
      throw new PassengerApiError(
        400,
        "DUPLICATE_PASSENGER_SEAT",
        "A passenger can only select one seat per flight.",
      );
    }

    for (let index = 0; index < passengers.length; index += 1) {
      const passenger = passengers[index]!;
      const hasSeat = passengerIndexes.includes(index);

      if (passenger.type === "INFANT" && hasSeat) {
        throw new PassengerApiError(
          400,
          "INFANT_SEAT_NOT_ALLOWED",
          "Infants do not receive a separate seat in this booking flow.",
        );
      }

      if (passenger.type !== "INFANT" && !hasSeat) {
        throw new PassengerApiError(
          400,
          "PASSENGER_SEAT_REQUIRED",
          `Passenger ${index + 1} must have one seat for each flight.`,
        );
      }
    }
  }

  return {
    contactEmail,
    contactPhone,
    passengers,
    flights,
  };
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

function calculateAgeOnDate(
  dateOfBirth: Date,
  travelDate: Date,
): number {
  let age = travelDate.getUTCFullYear() - dateOfBirth.getUTCFullYear();

  const birthdayNotReached =
    travelDate.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (
      travelDate.getUTCMonth() === dateOfBirth.getUTCMonth() &&
      travelDate.getUTCDate() < dateOfBirth.getUTCDate()
    );

  if (birthdayNotReached) {
    age -= 1;
  }

  return age;
}

function validatePassengerAges(
  passengers: HoldPassengerInput[],
  departureDate: Date,
): void {
  let adultCount = 0;
  let infantCount = 0;

  for (let index = 0; index < passengers.length; index += 1) {
    const passenger = passengers[index]!;
    const dateOfBirth = parseDateOnly(passenger.dateOfBirth);

    if (!dateOfBirth) {
      throw new PassengerApiError(
        400,
        "INVALID_DATE_OF_BIRTH",
        `Passenger ${index + 1} has an invalid date of birth.`,
      );
    }

    const age = calculateAgeOnDate(dateOfBirth, departureDate);

    if (age < 0) {
      throw new PassengerApiError(
        400,
        "INVALID_DATE_OF_BIRTH",
        `Passenger ${index + 1} cannot have a future date of birth.`,
      );
    }

    const expectedType: PassengerType =
      age < 2
        ? "INFANT"
        : age < 12
          ? "CHILD"
          : "ADULT";

    if (passenger.type !== expectedType) {
      throw new PassengerApiError(
        400,
        "PASSENGER_AGE_MISMATCH",
        `Passenger ${index + 1} has an incorrect passenger category for their age.`,
      );
    }

    if (expectedType === "ADULT") adultCount += 1;
    if (expectedType === "INFANT") infantCount += 1;
  }

  if (infantCount > adultCount) {
    throw new PassengerApiError(
      400,
      "INFANT_ADULT_RATIO_EXCEEDED",
      "Each infant must be accompanied by an adult.",
    );
  }
}

function decimalToCents(value: { toString(): string }): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.toString());

  if (!match) {
    throw new PassengerApiError(
      500,
      "INVALID_STORED_FARE",
      "A stored flight fare has an invalid amount.",
    );
  }

  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));

  return whole * 100 + fraction;
}

function centsToAmount(value: number): string {
  const whole = Math.floor(value / 100);
  const fraction = String(value % 100).padStart(2, "0");

  return `${whole}.${fraction}`;
}

function getPrismaErrorCode(error: unknown): string | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }

  return null;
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
  const now = new Date();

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

      aircraftAssignment: {
        select: {
          aircraftId: true,
        },
      },

      flightSeats: {
        select: {
          aircraftSeat: {
            select: {
              cabinClass: true,
            },
          },
          bookingSeats: {
            select: {
              status: true,
              holdExpiresAt: true,
            },
          },
        },
      },

      fares: {
        orderBy: {
          cabinClass: "asc",
        },
        select: {
          cabinClass: true,
          adultPrice: true,
          childPrice: true,
          infantPrice: true,
          currency: true,
        },
      },
    },
  });

  return flights.flatMap((flight) => {
    const flightDeparture = departureTimestamp(
      flight.departureDate,
      flight.departureTime,
    );

    if (flightDeparture <= now.getTime()) {
      return [];
    }

    if (!flight.aircraftAssignment) {
      return [];
    }

    const availableFares = flight.fares.flatMap((fare) => {
      const cabinSeats = flight.flightSeats.filter(
        (flightSeat) =>
          flightSeat.aircraftSeat.cabinClass === fare.cabinClass,
      );

      const availableSeats = cabinSeats.filter((flightSeat) => {
        const hasActiveBooking = flightSeat.bookingSeats.some(
          (bookingSeat) =>
            bookingSeat.status === "CONFIRMED" ||
            (
              bookingSeat.status === "HELD" &&
              (
                bookingSeat.holdExpiresAt === null ||
                bookingSeat.holdExpiresAt > now
              )
            ),
        );

        return !hasActiveBooking;
      }).length;

      if (availableSeats === 0) {
        return [];
      }

      return [{
        ...fare,
        availableSeats,
      }];
    });

    if (availableFares.length === 0) {
      return [];
    }

    return [{
      id: flight.id,
      flightNo: flight.flightNo,
      route: flight.route,
      departureDate: flight.departureDate.toISOString().slice(0, 10),
      departureTime: flight.departureTime,
      status: flight.status,
      airline: flight.airline,
      originAirport: flight.originAirport,
      destinationAirport: flight.destinationAirport,
      durationMinutes,
      fares: availableFares,
    }];
  });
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

router.get("/flights/:flightId/seats", async (req, res, next) => {
  try {
    const flightId = readQueryString(req.params.flightId);

    if (!flightId || flightId.length > 20) {
      throw new PassengerApiError(
        400,
        "INVALID_FLIGHT_ID",
        "A valid flight ID is required.",
      );
    }

    const flight = await prisma.flight.findUnique({
      where: { id: flightId },
      select: {
        id: true,
        status: true,
        departureDate: true,
        departureTime: true,

        aircraftAssignment: {
          select: {
            aircraftId: true,
          },
        },

        fares: {
          select: {
            cabinClass: true,
          },
        },

        flightSeats: {
          select: {
            id: true,

            aircraftSeat: {
              select: {
                seatNumber: true,
                rowNumber: true,
                columnLetter: true,
                cabinClass: true,
                isExitRow: true,
                isExtraLegroom: true,
              },
            },

            bookingSeats: {
              select: {
                status: true,
                holdExpiresAt: true,
              },
            },
          },
        },
      },
    });

    if (!flight) {
      throw new PassengerApiError(
        404,
        "FLIGHT_NOT_FOUND",
        "The requested flight could not be found.",
      );
    }

    const departureTime = departureTimestamp(
      flight.departureDate,
      flight.departureTime,
    );

    if (
      !BOOKABLE_FLIGHT_STATUSES.includes(flight.status) ||
      !Number.isFinite(departureTime) ||
      departureTime <= Date.now() ||
      !flight.aircraftAssignment ||
      flight.flightSeats.length === 0 ||
      flight.fares.length === 0
    ) {
      throw new PassengerApiError(
        409,
        "FLIGHT_NOT_BOOKABLE",
        "This flight is not currently available for booking.",
      );
    }

    const now = new Date();

    const seats = flight.flightSeats.map((flightSeat) => {
      const confirmedBooking = flightSeat.bookingSeats.some(
        (bookingSeat) => bookingSeat.status === "CONFIRMED",
      );

      const activeHold = flightSeat.bookingSeats.some(
        (bookingSeat) =>
          bookingSeat.status === "HELD" &&
          (
            bookingSeat.holdExpiresAt === null ||
            bookingSeat.holdExpiresAt > now
          ),
      );

      const status = confirmedBooking
        ? "CONFIRMED"
        : activeHold
          ? "HELD"
          : "AVAILABLE";

      return {
        flightSeatId: flightSeat.id,
        seatNumber: flightSeat.aircraftSeat.seatNumber,
        rowNumber: flightSeat.aircraftSeat.rowNumber,
        columnLetter: flightSeat.aircraftSeat.columnLetter,
        cabinClass: flightSeat.aircraftSeat.cabinClass,
        isExitRow: flightSeat.aircraftSeat.isExitRow,
        isExtraLegroom: flightSeat.aircraftSeat.isExtraLegroom,
        status,
      };
    });

    seats.sort(
      (a, b) =>
        a.rowNumber - b.rowNumber ||
        a.columnLetter.localeCompare(b.columnLetter),
    );

    res.status(200).json({
      flightId: flight.id,
      seats,
      summary: {
        totalSeats: seats.length,
        availableSeats: seats.filter(
          (seat) => seat.status === "AVAILABLE",
        ).length,
        heldSeats: seats.filter(
          (seat) => seat.status === "HELD",
        ).length,
        confirmedSeats: seats.filter(
          (seat) => seat.status === "CONFIRMED",
        ).length,
      },
    });
  } catch (error) {
    handleError(error, res, next);
  }
});


router.get("/bookings", async (req, res, next) => {
  try {
    if (!req.auth || req.auth.user.role !== "PASSENGER") {
      throw new PassengerApiError(
        401,
        "UNAUTHENTICATED",
        "Passenger authentication is required.",
      );
    }

    const bookings = await prisma.booking.findMany({
      where: {
        userId: req.auth.user.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        bookingReference: true,
        status: true,
        contactEmail: true,
        contactPhone: true,
        currency: true,
        totalAmount: true,
        expiresAt: true,
        confirmedAt: true,
        cancelledAt: true,
        createdAt: true,

        passengers: {
          select: {
            id: true,
            type: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
          },
        },

        flights: {
          select: {
            id: true,
            legType: true,
            cabinClass: true,
            fareAmount: true,

            flight: {
              select: {
                id: true,
                flightNo: true,
                departureDate: true,
                departureTime: true,
                gate: true,
                status: true,

                originAirport: {
                  select: {
                    code: true,
                    name: true,
                  },
                },

                destinationAirport: {
                  select: {
                    code: true,
                    name: true,
                  },
                },
              },
            },

            seats: {
              select: {
                id: true,
                status: true,
                holdExpiresAt: true,

                bookingPassenger: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                  },
                },

                flightSeat: {
                  select: {
                    aircraftSeat: {
                      select: {
                        seatNumber: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },

        payments: {
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            amount: true,
            currency: true,
            method: true,
            status: true,
            transactionReference: true,
            createdAt: true,
          },
        },
      },
    });

    res.status(200).json({
      bookings: bookings.map((booking) => ({
        ...booking,
        totalAmount: booking.totalAmount.toString(),

        passengers: booking.passengers.map((passenger) => ({
          ...passenger,
          dateOfBirth: passenger.dateOfBirth
            .toISOString()
            .slice(0, 10),
        })),

        flights: booking.flights.map((bookingFlight) => ({
          ...bookingFlight,
          fareAmount: bookingFlight.fareAmount.toString(),
          flight: {
            ...bookingFlight.flight,
            departureDate: bookingFlight.flight.departureDate
              .toISOString()
              .slice(0, 10),
          },
          seats: bookingFlight.seats.map((bookingSeat) => ({
            ...bookingSeat,
            seatNumber:
              bookingSeat.flightSeat.aircraftSeat.seatNumber,
          })),
        })),

        payments: booking.payments.map((payment) => ({
          ...payment,
          amount: payment.amount.toString(),
        })),
      })),
    });
  } catch (error) {
    handleError(error, res, next);
  }
});

router.post(
  "/bookings/hold",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      if (!req.auth || req.auth.user.role !== "PASSENGER") {
        throw new PassengerApiError(
          401,
          "UNAUTHENTICATED",
          "Passenger authentication is required.",
        );
      }

      const maxPassengers = await getSystemConfigurationValue(
  "booking.max_passengers",
);

const input = parseHoldBookingInput(req.body, maxPassengers);

const holdDurationMinutes = await getSystemConfigurationValue(
  "booking.hold_duration_minutes",
);
      const userId = req.auth.user.id;

      const result = await prisma.$transaction(async (tx) => {
        const now = new Date();
const expiresAt = new Date(
  now.getTime() + holdDurationMinutes * 60 * 1000,
);

        const selectedSeatIds = input.flights
          .flatMap((flight) =>
            flight.seats.map((seat) => seat.flightSeatId),
          )
          .sort();

        // Lock flights in a deterministic order.
        const flightIds = input.flights
          .map((flight) => flight.flightId)
          .sort();

        for (const flightId of flightIds) {
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "Flight"
            WHERE "id" = ${flightId}
            FOR UPDATE
          `;

          if (locked.length === 0) {
            throw new PassengerApiError(
              404,
              "FLIGHT_NOT_FOUND",
              "A selected flight could not be found.",
            );
          }
        }

        // Lock selected seat rows to serialize competing bookings.
        for (const seatId of selectedSeatIds) {
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "FlightSeat"
            WHERE "id" = ${seatId}::uuid
            FOR UPDATE
          `;

          if (locked.length === 0) {
            throw new PassengerApiError(
              400,
              "INVALID_SEAT_SELECTION",
              "A selected seat could not be found.",
            );
          }
        }

        const flightDetails = new Map<
          string,
          {
            id: string;
            flightNo: string;
            departureDate: Date;
            departureTime: string;
            originAirportId: string | null;
            destinationAirportId: string | null;
          }
        >();

        const legAmounts = new Map<string, number>();
        let totalCents = 0;
        let bookingCurrency: string | null = null;

        // Validate every flight, fare and selected seat.
        for (const leg of input.flights) {
          const flight = await tx.flight.findUnique({
            where: { id: leg.flightId },
            select: {
              id: true,
              flightNo: true,
              status: true,
              departureDate: true,
              departureTime: true,
              originAirportId: true,
              destinationAirportId: true,
              aircraftAssignment: {
                select: {
                  aircraftId: true,
                },
              },
            },
          });

          if (!flight) {
            throw new PassengerApiError(
              404,
              "FLIGHT_NOT_FOUND",
              "A selected flight could not be found.",
            );
          }

          const departure = departureTimestamp(
            flight.departureDate,
            flight.departureTime,
          );

          if (
            !BOOKABLE_FLIGHT_STATUSES.includes(flight.status) ||
            !Number.isFinite(departure) ||
            departure <= now.getTime() ||
            !flight.aircraftAssignment
          ) {
            throw new PassengerApiError(
              409,
              "FLIGHT_NOT_BOOKABLE",
              "A selected flight is no longer available for booking.",
            );
          }

          const fare = await tx.flightFare.findUnique({
            where: {
              flightId_cabinClass: {
                flightId: leg.flightId,
                cabinClass: leg.cabinClass,
              },
            },
          });

          if (!fare) {
            throw new PassengerApiError(
              409,
              "FARE_NOT_AVAILABLE",
              "The selected cabin class has no available fare.",
            );
          }

          if (bookingCurrency === null) {
            bookingCurrency = fare.currency;
          } else if (bookingCurrency !== fare.currency) {
            throw new PassengerApiError(
              409,
              "CURRENCY_MISMATCH",
              "All flights in a booking must use the same currency.",
            );
          }

          const flightSeats = await tx.flightSeat.findMany({
            where: {
              id: {
                in: leg.seats.map((seat) => seat.flightSeatId),
              },
              flightId: leg.flightId,
            },
            select: {
              id: true,
              aircraftSeat: {
                select: {
                  aircraftId: true,
                  seatNumber: true,
                  cabinClass: true,
                },
              },
            },
          });

          if (flightSeats.length !== leg.seats.length) {
            throw new PassengerApiError(
              400,
              "INVALID_SEAT_SELECTION",
              "A selected seat does not belong to the selected flight.",
            );
          }

          const seatsById = new Map(
            flightSeats.map((seat) => [seat.id, seat]),
          );

          for (const selection of leg.seats) {
            const seat = seatsById.get(selection.flightSeatId);

            if (
              !seat ||
              seat.aircraftSeat.aircraftId !==
                flight.aircraftAssignment.aircraftId
            ) {
              throw new PassengerApiError(
                400,
                "INVALID_SEAT_SELECTION",
                "A selected seat does not belong to the assigned aircraft.",
              );
            }

            if (
              seat.aircraftSeat.cabinClass !== leg.cabinClass
            ) {
              throw new PassengerApiError(
                400,
                "SEAT_CABIN_CLASS_MISMATCH",
                "A selected seat does not belong to the selected cabin class.",
              );
            }
          }

          const legCents = input.passengers.reduce(
            (sum, passenger) => {
              const price =
                passenger.type === "ADULT"
                  ? fare.adultPrice
                  : passenger.type === "CHILD"
                    ? fare.childPrice
                    : fare.infantPrice;

              return sum + decimalToCents(price);
            },
            0,
          );

          legAmounts.set(leg.flightId, legCents);
          totalCents += legCents;

          flightDetails.set(leg.flightId, {
            id: flight.id,
            flightNo: flight.flightNo,
            departureDate: flight.departureDate,
            departureTime: flight.departureTime,
            originAirportId: flight.originAirportId,
            destinationAirportId: flight.destinationAirportId,
          });
        }

        if (!bookingCurrency) {
          throw new PassengerApiError(
            400,
            "INVALID_BOOKING_CURRENCY",
            "A booking currency could not be determined.",
          );
        }

        // Passenger categories are based on the outbound departure date.
        const outboundLeg = input.flights.find(
          (flight) => flight.legType === "OUTBOUND",
        );

        const outboundFlight = outboundLeg
          ? flightDetails.get(outboundLeg.flightId)
          : undefined;

        if (!outboundFlight) {
          throw new PassengerApiError(
            400,
            "INVALID_BOOKING_LEGS",
            "An outbound flight is required.",
          );
        }

        validatePassengerAges(
          input.passengers,
          outboundFlight.departureDate,
        );

        // A return flight must follow the outbound route in reverse.
        const returnLeg = input.flights.find(
          (flight) => flight.legType === "RETURN",
        );

        if (returnLeg) {
          const returnFlight = flightDetails.get(returnLeg.flightId);

          if (
            !returnFlight ||
            !outboundFlight.originAirportId ||
            !outboundFlight.destinationAirportId ||
            returnFlight.originAirportId !==
              outboundFlight.destinationAirportId ||
            returnFlight.destinationAirportId !==
              outboundFlight.originAirportId ||
            departureTimestamp(
              returnFlight.departureDate,
              returnFlight.departureTime,
            ) <=
              departureTimestamp(
                outboundFlight.departureDate,
                outboundFlight.departureTime,
              )
          ) {
            throw new PassengerApiError(
              400,
              "INVALID_RETURN_ROUTE",
              "The return flight must follow the outbound route and departure.",
            );
          }
        }

        if (totalCents > 9_999_999_999) {
          throw new PassengerApiError(
            400,
            "BOOKING_AMOUNT_EXCEEDED",
            "The booking total exceeds the supported amount.",
          );
        }

        // Expire old holds associated with the selected seats.
        const expiredHolds = selectedSeatIds.length > 0
          ? await tx.bookingSeat.findMany({
              where: {
                flightSeatId: {
                  in: selectedSeatIds,
                },
                status: "HELD",
                holdExpiresAt: {
                  lte: now,
                },
              },
              select: {
                bookingFlight: {
                  select: {
                    bookingId: true,
                  },
                },
              },
            })
          : [];

        const expiredBookingIds = [
          ...new Set(
            expiredHolds.map((hold) => hold.bookingFlight.bookingId),
          ),
        ];

        if (expiredBookingIds.length > 0) {
          await tx.booking.updateMany({
            where: {
              id: {
                in: expiredBookingIds,
              },
              status: "PENDING",
              expiresAt: {
                lte: now,
              },
            },
            data: {
              status: "EXPIRED",
            },
          });

          await tx.bookingSeat.updateMany({
            where: {
              status: "HELD",
              bookingFlight: {
                bookingId: {
                  in: expiredBookingIds,
                },
              },
            },
            data: {
              status: "RELEASED",
            },
          });
        }

        // Recheck availability after releasing expired holds.
        const occupiedSeats = selectedSeatIds.length > 0
          ? await tx.bookingSeat.findMany({
              where: {
                flightSeatId: {
                  in: selectedSeatIds,
                },
                OR: [
                  {
                    status: "CONFIRMED",
                  },
                  {
                    status: "HELD",
                    OR: [
                      { holdExpiresAt: null },
                      { holdExpiresAt: { gt: now } },
                    ],
                  },
                ],
              },
              select: {
                flightSeatId: true,
              },
            })
          : [];

        if (occupiedSeats.length > 0) {
          throw new PassengerApiError(
            409,
            "SEAT_UNAVAILABLE",
            "One or more selected seats are no longer available. Refresh the seat map.",
          );
        }

        const booking = await tx.booking.create({
          data: {
            bookingReference: `SKY${randomUUID()
              .replace(/-/g, "")
              .slice(0, 12)
              .toUpperCase()}`,
            userId,
            status: "PENDING",
            contactEmail: input.contactEmail,
            contactPhone: input.contactPhone,
            currency: bookingCurrency,
            totalAmount: centsToAmount(totalCents),
            expiresAt,
          },
        });

        const passengerRecords = [];

        for (const passenger of input.passengers) {
          const passengerRecord = await tx.bookingPassenger.create({
            data: {
              bookingId: booking.id,
              type: passenger.type,
              firstName: passenger.firstName,
              lastName: passenger.lastName,
              dateOfBirth: parseDateOnly(passenger.dateOfBirth)!,
            },
          });

          passengerRecords.push(passengerRecord);
        }

        const flightSummaries: Array<{
          flightId: string;
          flightNo: string;
          legType: BookingLegType;
          cabinClass: CabinClass;
          fareAmount: string;
          seats: Array<{
            passengerIndex: number;
            flightSeatId: string;
          }>;
        }> = [];

        for (const leg of input.flights) {
          const bookingFlight = await tx.bookingFlight.create({
            data: {
              bookingId: booking.id,
              flightId: leg.flightId,
              legType: leg.legType,
              cabinClass: leg.cabinClass,
              fareAmount: centsToAmount(
                legAmounts.get(leg.flightId)!,
              ),
            },
          });

          for (const selection of leg.seats) {
            await tx.bookingSeat.create({
              data: {
                bookingFlightId: bookingFlight.id,
                bookingPassengerId:
                  passengerRecords[selection.passengerIndex]!.id,
                flightSeatId: selection.flightSeatId,
                status: "HELD",
                holdExpiresAt: expiresAt,
              },
            });
          }

          flightSummaries.push({
            flightId: leg.flightId,
            flightNo: flightDetails.get(leg.flightId)!.flightNo,
            legType: leg.legType,
            cabinClass: leg.cabinClass,
            fareAmount: centsToAmount(
              legAmounts.get(leg.flightId)!,
            ),
            seats: leg.seats,
          });
        }

        return {
          id: booking.id,
          bookingReference: booking.bookingReference,
          status: booking.status,
          contactEmail: booking.contactEmail,
          contactPhone: booking.contactPhone,
          currency: booking.currency,
          totalAmount: centsToAmount(totalCents),
          expiresAt: booking.expiresAt,
          passengers: passengerRecords.map((passenger) => ({
            id: passenger.id,
            type: passenger.type,
            firstName: passenger.firstName,
            lastName: passenger.lastName,
            dateOfBirth: passenger.dateOfBirth
              .toISOString()
              .slice(0, 10),
          })),
          flights: flightSummaries,
        };
      });

      res.status(201).json({
        booking: result,
      });
    } catch (error) {
      const prismaCode = getPrismaErrorCode(error);

      if (prismaCode === "P2002" || prismaCode === "P2034") {
        res.status(409).json({
          error: {
            code: "SEAT_UNAVAILABLE",
            message:
              "One or more selected seats are no longer available. Refresh the seat map.",
          },
        });
        return;
      }

      handleError(error, res, next);
    }
  },
);

router.post(
  "/bookings/:bookingId/cancel",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      if (!req.auth || req.auth.user.role !== "PASSENGER") {
        throw new PassengerApiError(
          401,
          "UNAUTHENTICATED",
          "Passenger authentication is required.",
        );
      }

      const bookingId = readQueryString(req.params.bookingId);

      if (
        !bookingId ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          bookingId,
        )
      ) {
        throw new PassengerApiError(
          400,
          "INVALID_BOOKING_ID",
          "A valid booking ID is required.",
        );
      }

      const userId = req.auth.user.id;

      const outcome = await prisma.$transaction(async (tx) => {
        // Serialize cancellation with payment and other booking operations.
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Booking"
          WHERE "id" = ${bookingId}::uuid
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new PassengerApiError(
            404,
            "BOOKING_NOT_FOUND",
            "Booking could not be found.",
          );
        }

        const booking = await tx.booking.findUnique({
          where: { id: bookingId },
          select: {
            id: true,
            userId: true,
            status: true,
          },
        });

        if (!booking || booking.userId !== userId) {
          throw new PassengerApiError(
            404,
            "BOOKING_NOT_FOUND",
            "Booking could not be found.",
          );
        }

        if (
          booking.status !== "PENDING" &&
          booking.status !== "CONFIRMED"
        ) {
          throw new PassengerApiError(
            409,
            "BOOKING_NOT_CANCELLABLE",
            "This booking can no longer be cancelled.",
          );
        }

        const bookingFlights = await tx.bookingFlight.findMany({
          where: {
            bookingId: booking.id,
          },
          select: {
            flight: {
              select: {
                departureDate: true,
                departureTime: true,
              },
            },
          },
        });

        if (bookingFlights.length === 0) {
          throw new PassengerApiError(
            409,
            "BOOKING_FLIGHTS_UNAVAILABLE",
            "The booking has no available flight information.",
          );
        }

        const now = new Date();

        const departureTimestamps = bookingFlights.map(({ flight }) =>
          departureTimestamp(
            flight.departureDate,
            flight.departureTime,
          ),
        );

        if (
          departureTimestamps.some(
            (departureTime) => !Number.isFinite(departureTime),
          )
        ) {
          throw new PassengerApiError(
            409,
            "BOOKING_FLIGHTS_UNAVAILABLE",
            "Flight departure information is invalid.",
          );
        }

        const hasDeparted = departureTimestamps.some(
          (departureTime) => departureTime <= now.getTime(),
        );

        if (hasDeparted) {
          throw new PassengerApiError(
            409,
            "BOOKING_DEPARTED",
            "A booking cannot be cancelled after one of its flights has departed.",
          );
        }

        const releasedSeats = await tx.bookingSeat.updateMany({
          where: {
            status: {
              in: ["HELD", "CONFIRMED"],
            },
            bookingFlight: {
              bookingId: booking.id,
            },
          },
          data: {
            status: "RELEASED",
            holdExpiresAt: null,
          },
        });

        await tx.booking.update({
          where: {
            id: booking.id,
          },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            expiresAt: null,
          },
        });

        return {
          bookingId: booking.id,
          cancelledAt: now,
          releasedSeats: releasedSeats.count,
        };
      });

      res.status(200).json({
        bookingId: outcome.bookingId,
        bookingStatus: "CANCELLED",
        cancelledAt: outcome.cancelledAt.toISOString(),
        releasedSeats: outcome.releasedSeats,
      });
    } catch (error) {
      handleError(error, res, next);
    }
  },
);
router.post(
  "/bookings/:bookingId/pay",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      if (!req.auth || req.auth.user.role !== "PASSENGER") {
        throw new PassengerApiError(
          401,
          "UNAUTHENTICATED",
          "Passenger authentication is required.",
        );
      }

      const bookingId = readQueryString(req.params.bookingId);

      if (!bookingId) {
        throw new PassengerApiError(
          400,
          "INVALID_BOOKING_ID",
          "A valid booking ID is required.",
        );
      }

      if (
        !isRecord(req.body) ||
        (req.body.result !== "SUCCESS" && req.body.result !== "FAILURE")
      ) {
        throw new PassengerApiError(
          400,
          "INVALID_PAYMENT_RESULT",
          "Payment result must be SUCCESS or FAILURE.",
        );
      }

      const simulationResult = req.body.result;
      const userId = req.auth.user.id;

      const outcome = await prisma.$transaction(async (tx) => {
        // Serialize payment attempts for the same booking.
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Booking"
          WHERE "id" = ${bookingId}::uuid
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new PassengerApiError(
            404,
            "BOOKING_NOT_FOUND",
            "Booking could not be found.",
          );
        }

        const booking = await tx.booking.findUnique({
          where: { id: bookingId },
          select: {
            id: true,
            userId: true,
            status: true,
            totalAmount: true,
            currency: true,
            expiresAt: true,
          },
        });

        if (!booking || booking.userId !== userId) {
          throw new PassengerApiError(
            404,
            "BOOKING_NOT_FOUND",
            "Booking could not be found.",
          );
        }

        if (booking.status !== "PENDING") {
          throw new PassengerApiError(
            409,
            "BOOKING_NOT_PAYABLE",
            "This booking is no longer awaiting payment.",
          );
        }

        const now = new Date();

        // Expire the booking and release all its held seats.
        if (!booking.expiresAt || booking.expiresAt <= now) {
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: "EXPIRED",
            },
          });

          await tx.bookingSeat.updateMany({
            where: {
              status: "HELD",
              bookingFlight: {
                bookingId: booking.id,
              },
            },
            data: {
              status: "RELEASED",
            },
          });

          return {
            expired: true as const,
          };
        }

        const heldSeats = await tx.bookingSeat.findMany({
          where: {
            bookingFlight: {
              bookingId: booking.id,
            },
          },
          select: {
            status: true,
            holdExpiresAt: true,
          },
        });

        const invalidHold = heldSeats.length === 0 ||
          heldSeats.some(
            (seat) =>
              seat.status !== "HELD" ||
              !seat.holdExpiresAt ||
              seat.holdExpiresAt <= now,
          );

        if (invalidHold) {
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: "EXPIRED",
            },
          });

          await tx.bookingSeat.updateMany({
            where: {
              status: "HELD",
              bookingFlight: {
                bookingId: booking.id,
              },
            },
            data: {
              status: "RELEASED",
            },
          });

          return {
            expired: true as const,
          };
        }

        const succeeded = simulationResult === "SUCCESS";

        const payment = await tx.payment.create({
          data: {
            bookingId: booking.id,
            amount: booking.totalAmount,
            currency: booking.currency,
            method: "SIMULATED",
            status: succeeded ? "SUCCEEDED" : "FAILED",
            transactionReference: `SIM${randomUUID()
              .replace(/-/g, "")
              .toUpperCase()}`,
            failureReason: succeeded
              ? null
              : "SIMULATED_PAYMENT_FAILURE",
          },
        });

        if (succeeded) {
          await tx.bookingSeat.updateMany({
            where: {
              status: "HELD",
              bookingFlight: {
                bookingId: booking.id,
              },
            },
            data: {
              status: "CONFIRMED",
              holdExpiresAt: null,
            },
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: "CONFIRMED",
              confirmedAt: now,
              expiresAt: null,
            },
          });
        } else {
          await tx.bookingSeat.updateMany({
            where: {
              status: "HELD",
              bookingFlight: {
                bookingId: booking.id,
              },
            },
            data: {
              status: "RELEASED",
            },
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: "CANCELLED",
              cancelledAt: now,
              expiresAt: null,
            },
          });
        }

        return {
          expired: false as const,
          bookingId: booking.id,
          bookingStatus: succeeded ? "CONFIRMED" : "CANCELLED",
          payment: {
            id: payment.id,
            transactionReference: payment.transactionReference,
            status: payment.status,
            amount: centsToAmount(
              decimalToCents(booking.totalAmount),
            ),
            currency: booking.currency,
            method: payment.method,
          },
        };
      });

      if (outcome.expired) {
        throw new PassengerApiError(
          409,
          "BOOKING_EXPIRED",
          "The booking hold has expired. Please select your seats again.",
        );
      }

      res.status(200).json({
        simulation: true,
        bookingId: outcome.bookingId,
        bookingStatus: outcome.bookingStatus,
        payment: outcome.payment,
      });
    } catch (error) {
      handleError(error, res, next);
    }
  },
);

export default router;