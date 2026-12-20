
import { Router } from "express";
import { performance } from "node:perf_hooks";

import { prisma } from "../lib/prisma.js";
import {
  getApiMonitoringMetrics,
  recordServiceError,
} from "../services/monitoring.service.js";
import { getDatabaseMonitoringSnapshot } from "../services/database-monitoring.service.js";

const router = Router();

// GET /admin/monitoring/api
// Returns API and basic database health metrics.
router.get("/api", async (_req, res, next) => {
  const checkedAt = new Date().toISOString();
  const databaseStartedAt = performance.now();

  let databaseStatus: "connected" | "disconnected" =
    "connected";

  let databaseResponseTimeMs: number | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;

    databaseResponseTimeMs = Number(
      (performance.now() - databaseStartedAt).toFixed(2),
    );
  } catch {
    databaseStatus = "disconnected";

    recordServiceError("DATABASE_UNAVAILABLE", 503);
  }

  try {
    const metrics = getApiMonitoringMetrics();

    const overallStatus =
      databaseStatus === "connected"
        ? "healthy"
        : "degraded";

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      status: overallStatus,
      checkedAt,
      api: {
        status: "healthy",
        service: "skyops-api",
        startedAt: metrics.startedAt,
        uptimeSeconds: metrics.uptimeSeconds,
        totalRequests: metrics.totalRequests,
        totalServerErrors: metrics.totalServerErrors,
        averageResponseTimeMs:
          metrics.averageResponseTimeMs,
        lastResponseTimeMs:
          metrics.lastResponseTimeMs,
        lastRequestAt: metrics.lastRequestAt,
      },
      database: {
        status: databaseStatus,
        responseTimeMs: databaseResponseTimeMs,
      },
      recentErrors: metrics.recentErrors,
    });
  } catch (error) {
    next(error);
  }
});

// GET /admin/monitoring/database
// Returns detailed PostgreSQL, migration, and backup monitoring data.
router.get("/database", async (_req, res, next) => {
  try {
    const snapshot = await getDatabaseMonitoringSnapshot();

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json(snapshot);
  } catch (error) {
    next(error);
  }
});

export default router;
