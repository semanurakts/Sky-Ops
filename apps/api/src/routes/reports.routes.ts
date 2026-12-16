
import { Router } from "express";
import { prisma } from "../lib/prisma.js";

const router = Router();

// GET /reports/summary
// SYSTEM_ADMIN and OPERATIONS_ADMIN endpoint. Returns aggregated operational report data.
router.get("/summary", async (_req, res, next) => {
  try {
    const [
      flightStatusGroups,
      restedCount,
      warningCount,
      criticalCount,
      topRouteGroups,
    ] = await Promise.all([
      prisma.flight.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),

      prisma.personnel.count({
        where: {
          fatiguePoint: { lt: 50 },
        },
      }),

      prisma.personnel.count({
        where: {
          fatiguePoint: {
            gte: 50,
            lt: 80,
          },
        },
      }),

      prisma.personnel.count({
        where: {
          fatiguePoint: { gte: 80 },
        },
      }),

      prisma.flight.groupBy({
        by: ["route"],
        where: {
          route: { not: "" },
        },
        _count: {
          _all: true,
        },
        orderBy: [
          {
            _count: {
              route: "desc",
            },
          },
          {
            route: "asc",
          },
        ],
        take: 5,
      }),
    ]);

    const countStatus = (status: string) =>
      flightStatusGroups.find((group) => group.status === status)
        ?._count._all ?? 0;

    const arrivedFlights = countStatus("ARRIVED");

    const ongoingFlights =
      countStatus("SCHEDULED") +
      countStatus("BOARDING") +
      countStatus("DEPARTED");

    const delayedFlights = countStatus("DELAYED");
    const cancelledFlights = countStatus("CANCELLED");

    const totalFlights = flightStatusGroups.reduce(
      (total, group) => total + group._count._all,
      0,
    );

    const totalPersonnel =
      restedCount + warningCount + criticalCount;

    res.status(200).json({
      generatedAt: new Date().toISOString(),

      flightPerformance: {
        arrived: arrivedFlights,
        ongoing: ongoingFlights,
        delayed: delayedFlights,
        cancelled: cancelledFlights,
        total: totalFlights,
      },

      personnelFatigue: {
        rested: restedCount,
        warning: warningCount,
        critical: criticalCount,
        total: totalPersonnel,
      },

      topRoutes: topRouteGroups.map((group) => ({
        route: group.route,
        count: group._count._all,
      })),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
