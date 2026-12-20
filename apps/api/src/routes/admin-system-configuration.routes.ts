import { Router } from "express";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";
import type { Prisma } from "../generated/prisma/client.js";

import { prisma } from "../lib/prisma.js";
import {
  isSystemConfigurationKey,
  listSystemConfigurations,
  updateSystemConfiguration,
} from "../services/system-configuration.service.js";

const router = Router();

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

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

// GET /admin/system-configuration
// Lists all approved, non-secret system configuration values.
router.get("/", async (_req, res, next) => {
  try {
    const configurations = await listSystemConfigurations();

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      configurations,
    });
  } catch (error) {
    next(error);
  }
});

// GET /admin/system-configuration/history
// Read-only, paginated configuration change history.
router.get("/history", async (req, res, next) => {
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

    const rawKey = getSingleValue(req.query.key);
    const key = rawKey?.trim();

    if (
      req.query.key !== undefined &&
      (!key || !isSystemConfigurationKey(key))
    ) {
      return res.status(400).json({
        error: {
          code: "INVALID_CONFIGURATION_KEY",
          message: "A valid configuration key is required.",
        },
      });
    }

    const where: Prisma.SystemConfigurationHistoryWhereInput = {};

    if (key) {
      where.configurationKey = key;
    }

    const [history, total] = await prisma.$transaction([
      prisma.systemConfigurationHistory.findMany({
        where,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.systemConfigurationHistory.count({ where }),
    ]);

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      history,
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

// PUT /admin/system-configuration/:key
// Updates one approved configuration value.
router.put("/:key", requireTrustedOrigin, async (req, res, next) => {
  try {
    const key = getSingleValue(req.params.key);

    if (!key || !isSystemConfigurationKey(key)) {
      return res.status(404).json({
        error: {
          code: "CONFIGURATION_NOT_FOUND",
          message: "The requested configuration does not exist.",
        },
      });
    }

    if (!isRecord(req.body) || !Object.hasOwn(req.body, "value")) {
      return res.status(400).json({
        error: {
          code: "INVALID_CONFIGURATION_VALUE",
          message: "A configuration value is required.",
        },
      });
    }

    if (!req.auth) {
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication is required.",
        },
      });
    }

    const result = await updateSystemConfiguration({
      key,
      value: req.body.value,
      actor: {
        userId: req.auth.user.id,
        email: req.auth.user.email,
        sessionId: req.auth.sessionId,
      },
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      configuration: result,
    });
  } catch (error) {
    if (error instanceof RangeError) {
      return res.status(400).json({
        error: {
          code: "INVALID_CONFIGURATION_VALUE",
          message: error.message,
        },
      });
    }

    next(error);
  }
});

export default router;