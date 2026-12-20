
import { Router } from "express";
import type {
  Prisma,
  SystemLogLevel,
} from "../generated/prisma/client.js";

import { prisma } from "../lib/prisma.js";

const router = Router();

const SYSTEM_LOG_LEVELS: readonly SystemLogLevel[] = [
  "INFO",
  "WARN",
  "ERROR",
];

const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

function getSingleValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function getPositiveInteger(
  value: unknown,
  fallback: number,
  maximum: number,
): number | null {
  const raw = getSingleValue(value);

  if (raw === null) {
    return value === undefined ? fallback : null;
  }

  if (!/^\d+$/.test(raw)) {
    return null;
  }

  const parsed = Number(raw);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > maximum
  ) {
    return null;
  }

  return parsed;
}

function parseDateTime(value: unknown): Date | null {
  const raw = getSingleValue(value);

  if (!raw || !ISO_DATE_TIME_PATTERN.test(raw)) {
    return null;
  }

  const parsed = new Date(raw);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// GET /admin/system-logs
// Read-only system log listing with filtering and pagination.
router.get("/", async (req, res, next) => {
  try {
    const page = getPositiveInteger(req.query.page, 1, 1000000);
    const pageSize = getPositiveInteger(
      req.query.pageSize,
      20,
      100,
    );

    if (page === null || pageSize === null) {
      return res.status(400).json({
        error: {
          code: "INVALID_PAGINATION",
          message:
            "Page and pageSize must be valid positive integers.",
        },
      });
    }

    const rawLevel = getSingleValue(req.query.level);
    const normalizedLevel = rawLevel?.toUpperCase();

    if (
      req.query.level !== undefined &&
      (!normalizedLevel ||
        !SYSTEM_LOG_LEVELS.includes(
          normalizedLevel as SystemLogLevel,
        ))
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_LOG_LEVEL",
          message: "A valid system log level is required.",
        },
      });
    }

    const source = getSingleValue(req.query.source)?.trim();

    if (
      req.query.source !== undefined &&
      (!source || source.length > 120)
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_LOG_SOURCE",
          message:
            "Log source must contain between 1 and 120 characters.",
        },
      });
    }

    const search = getSingleValue(req.query.search)?.trim();

    if (
      req.query.search !== undefined &&
      (!search || search.length > 200)
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_LOG_SEARCH",
          message:
            "Search text must contain between 1 and 200 characters.",
        },
      });
    }

    const statusCode = getPositiveInteger(
      req.query.statusCode,
      200,
      599,
    );

    if (
      req.query.statusCode !== undefined &&
      (statusCode === null ||
        statusCode < 100 ||
        statusCode > 599)
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_STATUS_CODE",
          message: "A valid HTTP status code is required.",
        },
      });
    }

    const from =
      req.query.from === undefined
        ? undefined
        : parseDateTime(req.query.from);

    const to =
      req.query.to === undefined
        ? undefined
        : parseDateTime(req.query.to);

    if (
      (req.query.from !== undefined && from === null) ||
      (req.query.to !== undefined && to === null) ||
      (from && to && from > to)
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_DATE_RANGE",
          message:
            "Dates must be valid ISO date-time values, and from must not be later than to.",
        },
      });
    }

    const where: Prisma.SystemLogWhereInput = {};

    if (normalizedLevel) {
      where.level = normalizedLevel as SystemLogLevel;
    }

    if (source) {
      where.source = source;
    }

    if (statusCode !== null && req.query.statusCode !== undefined) {
      where.statusCode = statusCode;
    }

    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }

    if (search) {
      where.OR = [
        {
          message: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          source: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          path: {
            contains: search,
            mode: "insensitive",
          },
        },
      ];
    }

    const [logs, total] = await prisma.$transaction([
      prisma.systemLog.findMany({
        where,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.systemLog.count({ where }),
    ]);

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      logs,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
