import { Router } from "express";
import type {
  AuditAction,
  Prisma,
} from "../generated/prisma/client.js";

import { prisma } from "../lib/prisma.js";

const router = Router();

const AUDIT_ACTIONS: readonly AuditAction[] = [
  "USER_CREATED",
  "USER_ROLE_CHANGED",
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "SESSION_REVOKED",
  "USER_SESSIONS_REVOKED",
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

// GET /admin/audit-logs
// Read-only audit log listing with filtering and pagination.
router.get("/", async (req, res, next) => {
  try {
    const page = getPositiveInteger(req.query.page, 1, 1000000);
    const pageSize = getPositiveInteger(req.query.pageSize, 20, 100);

    if (page === null || pageSize === null) {
      return res.status(400).json({
        error: {
          code: "INVALID_PAGINATION",
          message: "Page and pageSize must be valid positive integers.",
        },
      });
    }

    const rawAction = getSingleValue(req.query.action);
    const normalizedAction = rawAction?.toUpperCase();

    if (
      req.query.action !== undefined &&
      (!normalizedAction ||
        !AUDIT_ACTIONS.includes(normalizedAction as AuditAction))
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_AUDIT_ACTION",
          message: "A valid audit action is required.",
        },
      });
    }

    const actorUserId = getSingleValue(req.query.actorUserId);
    const targetUserId = getSingleValue(req.query.targetUserId);

    if (
      req.query.actorUserId !== undefined &&
      (!actorUserId || !UUID_PATTERN.test(actorUserId))
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_ACTOR_USER_ID",
          message: "A valid actor user ID is required.",
        },
      });
    }

    if (
      req.query.targetUserId !== undefined &&
      (!targetUserId || !UUID_PATTERN.test(targetUserId))
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_TARGET_USER_ID",
          message: "A valid target user ID is required.",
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

    const where: Prisma.AuditLogWhereInput = {};

    if (normalizedAction) {
      where.action = normalizedAction as AuditAction;
    }

    if (actorUserId) {
      where.actorUserId = actorUserId;
    }

    if (targetUserId) {
      where.targetUserId = targetUserId;
    }

    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }

    const [logs, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.auditLog.count({ where }),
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