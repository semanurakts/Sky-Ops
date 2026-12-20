
import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { logSystemError } from "../services/system-logger.service.js";

const router = Router();

router.get("/", (_req, res) => {
  return res.status(200).json({
    status: "ok",
    service: "skyops-api",
  });
});

router.get("/db", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    return res.status(200).json({
      status: "ok",
      database: "connected",
    });
  } catch (error) {
    res.locals.systemErrorLogged = true;

    void logSystemError(
      "DATABASE",
      "Database health check failed",
      {
        requestId: res.locals.requestId,
        method: req.method,
        path: req.path,
        statusCode: 503,
        metadata: {
          errorName:
            error instanceof Error
              ? error.name
              : "UnknownError",
        },
      },
    );

    return res.status(503).json({
      status: "error",
      database: "disconnected",
    });
  }
});

export default router;
