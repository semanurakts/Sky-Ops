import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { hashPassword } from "../services/password.service.js";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";
import type { Prisma } from "../generated/prisma/client.js";
import { writeAuditLog } from "../services/audit.service.js";

const router = Router();

// SYSTEM_ADMIN cannot be assigned through the user management API.
// A new SYSTEM_ADMIN must be provisioned through the secure admin script.
const USER_ROLES = [
  "OPERATIONS_ADMIN",
  "STAFF",
  "PASSENGER",
] as const;

type AssignableUserRole = (typeof USER_ROLES)[number];

// Never expose passwordHash through user management endpoints.
const USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  isActive: true,
  personnelId: true,
  createdAt: true,
  updatedAt: true,
  personnel: {
    select: {
      id: true,
      name: true,
      role: true,
    },
  },
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidRole(value: unknown): value is AssignableUserRole {
  return (
    typeof value === "string" &&
    USER_ROLES.includes(value as AssignableUserRole)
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

function isTransactionConflict(error: unknown): boolean {
  if (hasPrismaCode(error, "P2034")) {
    return true;
  }

  if (
    typeof error !== "object" ||
    error === null ||
    !("cause" in error)
  ) {
    return false;
  }

  const cause = error.cause;

  if (typeof cause !== "object" || cause === null) {
    return false;
  }

  return (
    ("originalCode" in cause && cause.originalCode === "40001") ||
    ("kind" in cause && cause.kind === "TransactionWriteConflict")
  );
}

function getSingleRouteParam(
  value: string | string[] | undefined,
): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;

  return typeof candidate === "string" && candidate.length > 0
    ? candidate
    : null;
}

router.get("/", async (req, res, next) => {
  try {
    const search = getQueryString(req.query.search);

    if (req.query.search !== undefined && search === null) {
      return res.status(400).json({
        error: {
          code: "INVALID_SEARCH",
          message: "Search must be a single text value.",
        },
      });
    }

    if (search && search.length > 120) {
      return res.status(400).json({
        error: {
          code: "INVALID_SEARCH",
          message: "Search cannot exceed 120 characters.",
        },
      });
    }

    const rawRole =
      req.query.role === undefined
        ? "ALL"
        : getQueryString(req.query.role)?.toUpperCase();

    if (
      !rawRole ||
      (rawRole !== "ALL" &&
        !FILTERABLE_USER_ROLES.includes(
          rawRole as (typeof FILTERABLE_USER_ROLES)[number],
        ))
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_ROLE_FILTER",
          message: "A valid user role is required.",
        },
      });
    }

    const rawStatus =
      req.query.status === undefined
        ? "ALL"
        : getQueryString(req.query.status)?.toUpperCase();

    const allowedStatuses: UserStatusFilter[] = [
      "ACTIVE",
      "INACTIVE",
      "ALL",
    ];

    if (
      !rawStatus ||
      !allowedStatuses.includes(rawStatus as UserStatusFilter)
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_STATUS_FILTER",
          message: "A valid account status is required.",
        },
      });
    }

    const role = rawRole as
      | (typeof FILTERABLE_USER_ROLES)[number]
      | "ALL";

    const status = rawStatus as UserStatusFilter;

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

    const where: Prisma.UserWhereInput = {};

    if (search) {
      where.OR = [
        {
          email: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          displayName: {
            contains: search,
            mode: "insensitive",
          },
        },
      ];
    }

    if (role !== "ALL") {
      where.role = role;
    }

    if (status === "ACTIVE") {
      where.isActive = true;
    } else if (status === "INACTIVE") {
      where.isActive = false;
    }

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: {
          createdAt: "desc",
        },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.user.count({ where }),
    ]);

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      users,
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
const FILTERABLE_USER_ROLES = [
  "SYSTEM_ADMIN",
  "OPERATIONS_ADMIN",
  "STAFF",
  "PASSENGER",
] as const;

type UserStatusFilter = "ACTIVE" | "INACTIVE" | "ALL";

function getQueryString(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function getPositiveInteger(
  value: unknown,
  fallback: number,
  maximum: number,
): number | null {
  if (value === undefined) {
    return fallback;
  }

  const raw = getQueryString(value);

  if (raw === null || !/^\d+$/.test(raw)) {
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

// GET /admin/users/personnel-options
// List personnel records that are not linked to a user account.
router.get("/personnel-options", async (_req, res, next) => {
  try {
    const personnel = await prisma.personnel.findMany({
      where: {
        user: {
          is: null,
        },
      },
      select: {
        id: true,
        name: true,
        role: true,
        status: true,
      },
      orderBy: {
        name: "asc",
      },
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ personnel });
  } catch (error) {
    next(error);
  }
});

// GET /admin/users/:id
// View user details without exposing password hashes.
router.get("/:id", async (req, res, next) => {
  try {
    const id = getSingleRouteParam(req.params.id);

    const UUID_PATTERN =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!id || !UUID_PATTERN.test(id)) {
      return res.status(400).json({
        error: {
          code: "INVALID_USER_ID",
          message: "A valid user ID is required.",
        },
      });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });

    if (!user) {
      return res.status(404).json({
        error: {
          code: "USER_NOT_FOUND",
          message: "User account not found.",
        },
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
});

// POST /admin/users
// Create a STAFF account linked to an existing Personnel record.
router.post("/", requireTrustedOrigin, async (req, res, next) => {
  try {
    const body = isRecord(req.body) ? req.body : {};

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string"
        ? body.password
        : "";

    const personnelId =
      typeof body.personnelId === "string"
        ? body.personnelId.trim()
        : "";

    const validEmail =
      email.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (
      !validEmail ||
      password.length < 14 ||
      password.length > 1024 ||
      !personnelId
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_REQUEST",
          message:
            "A valid email, a password of at least 14 characters, and a personnel ID are required.",
        },
      });
    }

const actor = req.auth?.user;
const actorSessionId = req.auth?.sessionId;

if (!actor || !actorSessionId) {
  return res.status(401).json({
    error: {
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    },
  });
}

    const passwordHash = await hashPassword(password);

    const result = await prisma.$transaction(
      async (tx) => {
        const personnel = await tx.personnel.findUnique({
          where: { id: personnelId },
          select: {
            id: true,
            user: {
              select: { id: true },
            },
          },
        });

        if (!personnel) {
          return { kind: "PERSONNEL_NOT_FOUND" } as const;
        }

        if (personnel.user) {
          return { kind: "PERSONNEL_ALREADY_LINKED" } as const;
        }

        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            role: "STAFF",
            personnelId,
          },
          select: USER_SELECT,
        });

await writeAuditLog({
  tx,
  actorUserId: actor.id,
  actorEmail: actor.email,
  actorSessionId,
  targetUserId: user.id,
  targetUserEmail: user.email,
  action: "USER_CREATED",
  targetType: "USER",
  targetId: user.id,
  metadata: {
    role: "STAFF",
    personnelId,
  },
});

        return { kind: "CREATED", user } as const;
      },
      { isolationLevel: "Serializable" },
    );

    if (result.kind === "PERSONNEL_NOT_FOUND") {
      return res.status(404).json({
        error: {
          code: "PERSONNEL_NOT_FOUND",
          message: "The selected personnel record does not exist.",
        },
      });
    }

    if (result.kind === "PERSONNEL_ALREADY_LINKED") {
      return res.status(409).json({
        error: {
          code: "PERSONNEL_ALREADY_LINKED",
          message: "This personnel record already has a user account.",
        },
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(201).json({ user: result.user });
  } catch (error) {
    if (hasPrismaCode(error, "P2002")) {
      return res.status(409).json({
        error: {
          code: "DUPLICATE_ACCOUNT",
          message: "The email or personnel record is already in use.",
        },
      });
    }

    if (isTransactionConflict(error)) {
      return res.status(409).json({
        error: {
          code: "TRANSACTION_CONFLICT",
          message: "The operation conflicted with another change. Please retry.",
        },
      });
    }

    next(error);
  }
});

// PATCH /admin/users/:id/role
// Change an account's application role.
router.patch("/:id/role", requireTrustedOrigin, async (req, res, next) => {
  try {
    const userId = getSingleRouteParam(req.params.id);

    if (!userId) {
      return res.status(400).json({
        error: {
          code: "INVALID_USER_ID",
          message: "A valid user ID is required.",
        },
      });
    }

    const actor = req.auth?.user;
const actorSessionId = req.auth?.sessionId;
const actorId = actor?.id;
    const body = isRecord(req.body) ? req.body : {};
    const nextRole = body.role;

if (!actor || !actorSessionId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication is required.",
        },
      });
    }

    if (!isValidRole(nextRole)) {
      return res.status(400).json({
        error: {
          code: "INVALID_ROLE",
          message:
            "A valid assignable role is required. SYSTEM_ADMIN cannot be assigned through this endpoint.",
        },
      });
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({
          where: { id: userId },
select: {
  id: true,
  email: true,
  role: true,
  isActive: true,
  personnelId: true,
},
        });

        if (!target) {
          return { kind: "NOT_FOUND" } as const;
        }

        // Prevent an administrator from changing their own role.
        if (target.id === actorId) {
          return { kind: "SELF_ROLE_CHANGE" } as const;
        }

        // SYSTEM_ADMIN accounts cannot be demoted through this endpoint.
        if (target.role === "SYSTEM_ADMIN") {
          return { kind: "SYSTEM_ADMIN_ROLE_PROTECTED" } as const;
        }

        let personnelId: string | null = null;

        if (nextRole === "STAFF") {
          const requestedPersonnelId =
            typeof body.personnelId === "string" &&
            body.personnelId.trim()
              ? body.personnelId.trim()
              : target.personnelId;

          if (!requestedPersonnelId) {
            return { kind: "PERSONNEL_REQUIRED" } as const;
          }

          const personnel = await tx.personnel.findUnique({
            where: { id: requestedPersonnelId },
            select: {
              id: true,
              user: {
                select: { id: true },
              },
            },
          });

          if (!personnel) {
            return { kind: "PERSONNEL_NOT_FOUND" } as const;
          }

          if (personnel.user && personnel.user.id !== target.id) {
            return { kind: "PERSONNEL_ALREADY_LINKED" } as const;
          }

          personnelId = requestedPersonnelId;
        }

        const user = await tx.user.update({
          where: { id: userId },
          data: {
            role: nextRole,
            personnelId,
          },
          select: USER_SELECT,
        });

let revokedSessionCount = 0;

if (target.role !== nextRole) {
  const revokedSessions = await tx.session.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  revokedSessionCount = revokedSessions.count;
}

if (
  target.role !== user.role ||
  target.personnelId !== user.personnelId
) {
  await writeAuditLog({
    tx,
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorSessionId,
    targetUserId: user.id,
    targetUserEmail: user.email,
    action: "USER_ROLE_CHANGED",
    targetType: "USER",
    targetId: user.id,
    metadata: {
      previousRole: target.role,
      nextRole: user.role,
      previousPersonnelId: target.personnelId,
      nextPersonnelId: user.personnelId,
      revokedSessionCount,
    },
  });
}

return { kind: "UPDATED", user } as const;
      },
      { isolationLevel: "Serializable" },
    );

    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({
        error: {
          code: "USER_NOT_FOUND",
          message: "User account not found.",
        },
      });
    }

    if (result.kind === "SELF_ROLE_CHANGE") {
      return res.status(403).json({
        error: {
          code: "SELF_ROLE_CHANGE_FORBIDDEN",
          message: "You cannot change your own role.",
        },
      });
    }

    if (result.kind === "SYSTEM_ADMIN_ROLE_PROTECTED") {
      return res.status(403).json({
        error: {
          code: "SYSTEM_ADMIN_ROLE_PROTECTED",
          message:
            "SYSTEM_ADMIN accounts cannot be changed through user management.",
        },
      });
    }

    if (result.kind === "PERSONNEL_REQUIRED") {
      return res.status(400).json({
        error: {
          code: "PERSONNEL_REQUIRED",
          message: "A personnel record is required for a STAFF account.",
        },
      });
    }

    if (result.kind === "PERSONNEL_NOT_FOUND") {
      return res.status(404).json({
        error: {
          code: "PERSONNEL_NOT_FOUND",
          message: "The selected personnel record does not exist.",
        },
      });
    }

    if (result.kind === "PERSONNEL_ALREADY_LINKED") {
      return res.status(409).json({
        error: {
          code: "PERSONNEL_ALREADY_LINKED",
          message: "This personnel record belongs to another user account.",
        },
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ user: result.user });
  } catch (error) {
    if (isTransactionConflict(error)) {
      return res.status(409).json({
        error: {
          code: "TRANSACTION_CONFLICT",
          message: "The operation conflicted with another change. Please retry.",
        },
      });
    }

    next(error);
  }
});

// PATCH /admin/users/:id/status
// Activate or deactivate an account.
router.patch("/:id/status", requireTrustedOrigin, async (req, res, next) => {
  try {
    const userId = getSingleRouteParam(req.params.id);

    if (!userId) {
      return res.status(400).json({
        error: {
          code: "INVALID_USER_ID",
          message: "A valid user ID is required.",
        },
      });
    }

const actor = req.auth?.user;
const actorSessionId = req.auth?.sessionId;
const actorId = actor?.id;
    const body = isRecord(req.body) ? req.body : {};
    const isActive = body.isActive;

if (!actor || !actorSessionId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication is required.",
        },
      });
    }

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        error: {
          code: "INVALID_STATUS",
          message: "The isActive field must be a boolean.",
        },
      });
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({
          where: { id: userId },
select: {
  id: true,
  email: true,
  role: true,
  isActive: true,
},
        });

        if (!target) {
          return { kind: "NOT_FOUND" } as const;
        }

        if (target.id === actorId && isActive === false) {
          return { kind: "SELF_DEACTIVATION" } as const;
        }

        // Prevent changes to SYSTEM_ADMIN accounts through this endpoint.
        if (target.role === "SYSTEM_ADMIN") {
          return { kind: "SYSTEM_ADMIN_STATUS_PROTECTED" } as const;
        }

       const user = await tx.user.update({
  where: { id: userId },
  data: {
    isActive,
  },
  select: USER_SELECT,
});

let revokedSessionCount = 0;

if (!isActive) {
  const revokedSessions = await tx.session.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  revokedSessionCount = revokedSessions.count;
}

if (target.isActive !== user.isActive) {
  await writeAuditLog({
    tx,
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorSessionId,
    targetUserId: user.id,
    targetUserEmail: user.email,
    action: user.isActive
      ? "USER_ACTIVATED"
      : "USER_DEACTIVATED",
    targetType: "USER",
    targetId: user.id,
    metadata: {
      previousIsActive: target.isActive,
      nextIsActive: user.isActive,
      revokedSessionCount,
    },
  });
}

return { kind: "UPDATED", user } as const;
      },
      { isolationLevel: "Serializable" },
    );

    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({
        error: {
          code: "USER_NOT_FOUND",
          message: "User account not found.",
        },
      });
    }

    if (result.kind === "SELF_DEACTIVATION") {
      return res.status(403).json({
        error: {
          code: "SELF_DEACTIVATION_FORBIDDEN",
          message: "You cannot deactivate your own account.",
        },
      });
    }

    if (result.kind === "SYSTEM_ADMIN_STATUS_PROTECTED") {
      return res.status(403).json({
        error: {
          code: "SYSTEM_ADMIN_STATUS_PROTECTED",
          message:
            "SYSTEM_ADMIN accounts cannot be activated or deactivated through user management.",
        },
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ user: result.user });
  } catch (error) {
    if (isTransactionConflict(error)) {
      return res.status(409).json({
        error: {
          code: "TRANSACTION_CONFLICT",
          message: "The operation conflicted with another change. Please retry.",
        },
      });
    }

    next(error);
  }
});

export default router;
