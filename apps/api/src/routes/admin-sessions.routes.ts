
import { Router } from "express";
import type { Prisma } from "../generated/prisma/client.js";

import { prisma } from "../lib/prisma.js";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";
import { writeAuditLog } from "../services/audit.service.js";

const router = Router();

type SessionStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "INACTIVE" | "ALL";

const SESSION_SELECT = {
  id: true,
  userId: true,
  createdAt: true,
  lastSeenAt: true,
  expiresAt: true,
  revokedAt: true,
  user: {
    select: {
      id: true,
      email: true,
      displayName: true,
      role: true,
      isActive: true,
    },
  },
} as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    return fallback;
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

function getSessionStatus(
  session: {
    expiresAt: Date;
    revokedAt: Date | null;
    user: { isActive: boolean };
  },
  now: Date,
): Exclude<SessionStatus, "ALL"> {
  if (session.revokedAt !== null) {
    return "REVOKED";
  }

  if (session.expiresAt <= now) {
    return "EXPIRED";
  }

  if (!session.user.isActive) {
    return "INACTIVE";
  }

  return "ACTIVE";
}

function applyStatusFilter(
  where: Prisma.SessionWhereInput,
  status: SessionStatus,
  now: Date,
): void {
  switch (status) {
    case "ACTIVE":
      where.revokedAt = null;
      where.expiresAt = { gt: now };
      where.user = { is: { isActive: true } };
      break;

    case "EXPIRED":
      where.revokedAt = null;
      where.expiresAt = { lte: now };
      break;

    case "REVOKED":
      where.revokedAt = { not: null };
      break;

    case "INACTIVE":
      where.revokedAt = null;
      where.expiresAt = { gt: now };
      where.user = { is: { isActive: false } };
      break;

    case "ALL":
      break;
  }
}

// GET /admin/sessions
// List sessions with pagination and status filtering.
router.get("/sessions", async (req, res, next) => {
  try {
    const rawStatus = (
      getSingleValue(req.query.status) ?? "ACTIVE"
    ).toUpperCase();

    const allowedStatuses: SessionStatus[] = [
      "ACTIVE",
      "EXPIRED",
      "REVOKED",
      "INACTIVE",
      "ALL",
    ];

    if (!allowedStatuses.includes(rawStatus as SessionStatus)) {
      return res.status(400).json({
        error: {
          code: "INVALID_SESSION_STATUS",
          message: "A valid session status is required.",
        },
      });
    }

    const status = rawStatus as SessionStatus;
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

    const requestedUserId = getSingleValue(req.query.userId);

    if (requestedUserId && !UUID_PATTERN.test(requestedUserId)) {
      return res.status(400).json({
        error: {
          code: "INVALID_USER_ID",
          message: "A valid user ID is required.",
        },
      });
    }

    const now = new Date();
    const where: Prisma.SessionWhereInput = {};

    applyStatusFilter(where, status, now);

    if (requestedUserId) {
      where.userId = requestedUserId;
    }

    const [sessions, total] = await prisma.$transaction([
      prisma.session.findMany({
        where,
        select: SESSION_SELECT,
        orderBy: [
          { lastSeenAt: "desc" },
          { createdAt: "desc" },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.session.count({ where }),
    ]);

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      sessions: sessions.map((session) => ({
        ...session,
        status: getSessionStatus(session, now),
        isCurrent: session.id === req.auth?.sessionId,
      })),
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

// GET /admin/sessions/:id
// View a single session without exposing its token or token hash.
router.get("/sessions/:id", async (req, res, next) => {
  try {
    const id = getSingleValue(req.params.id);

    if (!id || !UUID_PATTERN.test(id)) {
      return res.status(400).json({
        error: {
          code: "INVALID_SESSION_ID",
          message: "A valid session ID is required.",
        },
      });
    }

    const session = await prisma.session.findUnique({
      where: { id },
      select: SESSION_SELECT,
    });

    if (!session) {
      return res.status(404).json({
        error: {
          code: "SESSION_NOT_FOUND",
          message: "Session not found.",
        },
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      session: {
        ...session,
        status: getSessionStatus(session, new Date()),
        isCurrent: session.id === req.auth?.sessionId,
      },
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /admin/sessions/:id
// Revoke one active session. The current administrator session is protected.
// DELETE /admin/sessions/:id
// Revoke one active session. The current administrator session is protected.
router.delete(
  "/sessions/:id",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      const id = getSingleValue(req.params.id);
      const actor = req.auth?.user;
      const currentSessionId = req.auth?.sessionId;

      if (!id || !UUID_PATTERN.test(id)) {
        return res.status(400).json({
          error: {
            code: "INVALID_SESSION_ID",
            message: "A valid session ID is required.",
          },
        });
      }

      if (!actor || !currentSessionId) {
        return res.status(401).json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication is required.",
          },
        });
      }

      if (id === currentSessionId) {
        return res.status(403).json({
          error: {
            code: "CURRENT_SESSION_PROTECTED",
            message: "You cannot revoke your current administrator session.",
          },
        });
      }

      const now = new Date();

      const result = await prisma.$transaction(async (tx) => {
        const existing = await tx.session.findUnique({
          where: { id },
          select: SESSION_SELECT,
        });

        if (!existing) {
          return { kind: "NOT_FOUND" } as const;
        }

        if (
          existing.revokedAt !== null ||
          existing.expiresAt <= now ||
          !existing.user.isActive
        ) {
          return { kind: "NOT_ACTIVE" } as const;
        }

        const updated = await tx.session.updateMany({
          where: {
            id,
            revokedAt: null,
            expiresAt: { gt: now },
            user: { is: { isActive: true } },
          },
          data: {
            revokedAt: now,
          },
        });

        if (updated.count !== 1) {
          return { kind: "NOT_ACTIVE" } as const;
        }

        await writeAuditLog({
          tx,
          actorUserId: actor.id,
          actorEmail: actor.email,
          actorSessionId: currentSessionId,
          targetUserId: existing.user.id,
          targetUserEmail: existing.user.email,
          action: "SESSION_REVOKED",
          targetType: "SESSION",
          targetId: existing.id,
          metadata: {
            sessionCreatedAt: existing.createdAt.toISOString(),
            sessionExpiresAt: existing.expiresAt.toISOString(),
          },
        });

        const updatedSession = await tx.session.findUnique({
          where: { id },
          select: SESSION_SELECT,
        });

        return {
          kind: "REVOKED",
          session: updatedSession,
        } as const;
      });

      if (result.kind === "NOT_FOUND") {
        return res.status(404).json({
          error: {
            code: "SESSION_NOT_FOUND",
            message: "Session not found.",
          },
        });
      }

      if (result.kind === "NOT_ACTIVE") {
        return res.status(409).json({
          error: {
            code: "SESSION_NOT_ACTIVE",
            message: "Only active sessions can be revoked.",
          },
        });
      }

      res.setHeader("Cache-Control", "no-store");

      return res.status(200).json({
        revoked: true,
        session: result.session
          ? {
              ...result.session,
              status: "REVOKED",
              isCurrent: false,
            }
          : null,
      });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /admin/users/:userId/sessions
// Revoke all active sessions belonging to one user.
// The administrator's current session is always preserved.
router.delete(
  "/users/:userId/sessions",
  requireTrustedOrigin,
  async (req, res, next) => {
    try {
      const userId = getSingleValue(req.params.userId);
      const actor = req.auth?.user;
      const currentSessionId = req.auth?.sessionId;

      if (!userId || !UUID_PATTERN.test(userId)) {
        return res.status(400).json({
          error: {
            code: "INVALID_USER_ID",
            message: "A valid user ID is required.",
          },
        });
      }

      if (!actor || !currentSessionId) {
        return res.status(401).json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication is required.",
          },
        });
      }

      const now = new Date();

      const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            email: true,
          },
        });

        if (!user) {
          return { kind: "NOT_FOUND" } as const;
        }

        const revokedSessions = await tx.session.updateMany({
          where: {
            userId,
            id: { not: currentSessionId },
            revokedAt: null,
            expiresAt: { gt: now },
            user: {
              is: { isActive: true },
            },
          },
          data: {
            revokedAt: now,
          },
        });

        await writeAuditLog({
          tx,
          actorUserId: actor.id,
          actorEmail: actor.email,
          actorSessionId: currentSessionId,
          targetUserId: user.id,
          targetUserEmail: user.email,
          action: "USER_SESSIONS_REVOKED",
          targetType: "USER",
          targetId: user.id,
          metadata: {
            revokedSessionCount: revokedSessions.count,
            currentSessionPreserved: userId === actor.id,
          },
        });

        return {
          kind: "UPDATED",
          userId: user.id,
          revokedCount: revokedSessions.count,
        } as const;
      });

      if (result.kind === "NOT_FOUND") {
        return res.status(404).json({
          error: {
            code: "USER_NOT_FOUND",
            message: "User account not found.",
          },
        });
      }

      res.setHeader("Cache-Control", "no-store");

      return res.status(200).json({
        userId: result.userId,
        revokedCount: result.revokedCount,
        currentSessionPreserved: userId === actor.id,
      });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
