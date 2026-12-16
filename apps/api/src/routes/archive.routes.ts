import { Router } from "express";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

const router = Router();

const PAGE_SIZE = 15;
const MAX_SEARCH_LENGTH = 100;
const ARCHIVE_DAYS = 30;

// Calculate the date threshold using a date-only UTC value.
function getArchiveCutoffDate(): Date {
  const now = new Date();

  const cutoff = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    ),
  );

  cutoff.setUTCDate(cutoff.getUTCDate() - ARCHIVE_DAYS);

  return cutoff;
}

// GET /archive
// Read-only archive listing; access is restricted to SYSTEM_ADMIN and OPERATIONS_ADMIN in app.ts.
router.get("/", async (req, res, next) => {
  try {
    const pageValue =
      typeof req.query.page === "string"
        ? req.query.page
        : "1";

    const page = Number(pageValue);

    if (!Number.isSafeInteger(page) || page < 1) {
      res.status(400).json({
        error: {
          code: "INVALID_PAGINATION",
          message: "Page must be a positive integer.",
        },
      });
      return;
    }

    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : "";

    if (search.length > MAX_SEARCH_LENGTH) {
      res.status(400).json({
        error: {
          code: "INVALID_SEARCH",
          message: "Search text is too long.",
        },
      });
      return;
    }

    const filters: Prisma.FlightWhereInput[] = [
      {
        departureDate: {
          lt: getArchiveCutoffDate(),
        },
      },
      {
        status: {
          in: ["ARRIVED", "CANCELLED"],
        },
      },
    ];

    if (search) {
      filters.push({
        OR: [
          {
            flightNo: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            route: {
              contains: search,
              mode: "insensitive",
            },
          },
        ],
      });
    }

    const where: Prisma.FlightWhereInput = {
      AND: filters,
    };

    const skip = (page - 1) * PAGE_SIZE;

    const [total, flights] = await Promise.all([
      prisma.flight.count({
        where,
      }),

      prisma.flight.findMany({
        where,
        skip,
        take: PAGE_SIZE,
        orderBy: [
          { departureDate: "desc" },
          { departureTime: "desc" },
        ],
        select: {
          id: true,
          flightNo: true,
          route: true,
          departureDate: true,
          departureTime: true,
          status: true,
          pilot: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
    ]);

    res.status(200).json({
      flights: flights.map((flight) => ({
        ...flight,
        departureDate: flight.departureDate
          .toISOString()
          .slice(0, 10),
      })),

      pagination: {
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE),
        hasNext: page * PAGE_SIZE < total,
        hasPrevious: page > 1,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;