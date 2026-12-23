
import { randomBytes } from "node:crypto";
import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { requireTrustedOrigin } from "../middleware/origin.middleware.js";

const router = Router();

const PERSONNEL_ROLES = ["Pilot", "Kabin Memuru"] as const;

const PERSONNEL_SELECT = {
  id: true,
  personnelNumber: true,
  name: true,
  role: true,
  genderId: true,
  lastUpdate: true,
  flightHours: true,
  dailyFlightHours: true,
  fatiguePoint: true,
  status: true,
  risk: true,
  currentLocation: true,
  currentAirportId: true,
  gender: {
    select: {
      id: true,
      name: true,
      icon: true,
    },
  },
  currentAirport: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
  _count: {
    select: {
      pilotFlights: true,
      crewAssignments: true,
    },
  },
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getRouteId(value: string | string[] | undefined): string | null {
  const id = Array.isArray(value) ? value[0] : value;

  return typeof id === "string" && id.length > 0 && id.length <= 20
    ? id
    : null;
}

function sendError(
  res: Parameters<Parameters<typeof router.get>[1]>[1],
  status: number,
  code: string,
  message: string,
) {
  return res.status(status).json({
    error: { code, message },
  });
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

async function genderExists(id: string): Promise<boolean> {
  const gender = await prisma.gender.findUnique({
    where: { id },
    select: { id: true },
  });

  return gender !== null;
}

// GET /personnel
// SYSTEM_ADMIN and OPERATIONS_ADMIN only. List personnel with their current airport and gender.
router.get("/", async (_req, res, next) => {
  try {
    const personnel = await prisma.personnel.findMany({
      select: PERSONNEL_SELECT,
      orderBy: { createdAt: "desc" },
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ personnel });
  } catch (error) {
    next(error);
  }
});

// GET /personnel/:id/history
// Returns the five most recent flights involving this person.
router.get("/:id/history", async (req, res, next) => {
  try {
    const id = getRouteId(req.params.id);

    if (!id) {
      return sendError(res, 400, "INVALID_PERSONNEL_ID", "A valid personnel ID is required.");
    }

    const person = await prisma.personnel.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!person) {
      return sendError(res, 404, "PERSONNEL_NOT_FOUND", "Personnel record not found.");
    }

    const flights = await prisma.flight.findMany({
      where: {
        OR: [
          { pilotId: id },
          { crewAssignments: { some: { personnelId: id } } },
        ],
      },
      select: {
        id: true,
        flightNo: true,
        route: true,
        departureDate: true,
        departureTime: true,
        status: true,
        gate: true,
        airline: {
          select: {
            code: true,
            name: true,
          },
        },
      },
      orderBy: [
        { departureDate: "desc" },
        { departureTime: "desc" },
      ],
      take: 5,
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ flights });
  } catch (error) {
    next(error);
  }
});

// GET /personnel/:id
router.get("/:id", async (req, res, next) => {
  try {
    const id = getRouteId(req.params.id);

    if (!id) {
      return sendError(res, 400, "INVALID_PERSONNEL_ID", "A valid personnel ID is required.");
    }

    const personnel = await prisma.personnel.findUnique({
      where: { id },
      select: PERSONNEL_SELECT,
    });

    if (!personnel) {
      return sendError(res, 404, "PERSONNEL_NOT_FOUND", "Personnel record not found.");
    }

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({ personnel });
  } catch (error) {
    next(error);
  }
});

// POST /personnel
router.post("/", requireTrustedOrigin, async (req, res, next) => {
  try {
    const body = isRecord(req.body) ? req.body : {};

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";
    const genderId =
      typeof body.genderId === "string" ? body.genderId.trim() : "";

    if (
      name.length < 2 ||
      name.length > 150 ||
      !PERSONNEL_ROLES.includes(role as (typeof PERSONNEL_ROLES)[number]) ||
      !genderId ||
      genderId.length > 10
    ) {
      return sendError(
        res,
        400,
        "INVALID_PERSONNEL",
        "A valid name, role and gender are required.",
      );
    }

    if (!(await genderExists(genderId))) {
      return sendError(res, 400, "INVALID_GENDER", "The selected gender does not exist.");
    }

    const personnel = await prisma.personnel.create({
      data: {
        id: randomBytes(10).toString("hex"),
        name,
        role,
        genderId,
        lastUpdate: new Date(),
        flightHours: 0,
        dailyFlightHours: 0,
        fatiguePoint: 0,
        status: "Müsait",
        risk: "Düşük",
      },
      select: PERSONNEL_SELECT,
    });

    res.setHeader("Cache-Control", "no-store");

    return res.status(201).json({ personnel });
  } catch (error) {
    if (hasPrismaCode(error, "P2002")) {
      return sendError(res, 409, "DUPLICATE_PERSONNEL", "This personnel record already exists.");
    }

    next(error);
  }
});

// PATCH /personnel/:id
router.patch("/:id", requireTrustedOrigin, async (req, res, next) => {
  try {
    const id = getRouteId(req.params.id);

    if (!id) {
      return sendError(res, 400, "INVALID_PERSONNEL_ID", "A valid personnel ID is required.");
    }

    const body = isRecord(req.body) ? req.body : {};
    const data: {
      name?: string;
      role?: string;
      genderId?: string;
      lastUpdate?: Date;
    } = {};

    if (body.name !== undefined) {
      if (typeof body.name !== "string") {
        return sendError(res, 400, "INVALID_NAME", "A valid personnel name is required.");
      }

      const name = body.name.trim();

      if (name.length < 2 || name.length > 150) {
        return sendError(res, 400, "INVALID_NAME", "Name must contain between 2 and 150 characters.");
      }

      data.name = name;
    }

    if (body.role !== undefined) {
      if (
        typeof body.role !== "string" ||
        !PERSONNEL_ROLES.includes(body.role.trim() as (typeof PERSONNEL_ROLES)[number])
      ) {
        return sendError(res, 400, "INVALID_ROLE", "A valid personnel role is required.");
      }

      data.role = body.role.trim();
    }

    if (body.genderId !== undefined) {
      if (typeof body.genderId !== "string" || !body.genderId.trim()) {
        return sendError(res, 400, "INVALID_GENDER", "A valid gender is required.");
      }

      const genderId = body.genderId.trim();

      if (!(await genderExists(genderId))) {
        return sendError(res, 400, "INVALID_GENDER", "The selected gender does not exist.");
      }

      data.genderId = genderId;
    }

    if (Object.keys(data).length === 0) {
      return sendError(res, 400, "EMPTY_UPDATE", "At least one editable field is required.");
    }

    const existing = await prisma.personnel.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        _count: {
          select: {
            pilotFlights: true,
            crewAssignments: true,
          },
        },
      },
    });

    if (!existing) {
      return sendError(res, 404, "PERSONNEL_NOT_FOUND", "Personnel record not found.");
    }

    if (
      data.role &&
      data.role !== existing.role &&
      (existing._count.pilotFlights > 0 || existing._count.crewAssignments > 0)
    ) {
      return sendError(
        res,
        409,
        "PERSONNEL_ROLE_IN_USE",
        "The role cannot be changed because this person has flight assignments.",
      );
    }

    data.lastUpdate = new Date();

    const personnel = await prisma.personnel.update({
      where: { id },
      data,
      select: PERSONNEL_SELECT,
    });

    return res.status(200).json({ personnel });
  } catch (error) {
    next(error);
  }
});

// DELETE /personnel/:id
// Personnel with flight assignments or linked user accounts cannot be deleted.
router.delete("/:id", requireTrustedOrigin, async (req, res, next) => {
  try {
    const id = getRouteId(req.params.id);

    if (!id) {
      return sendError(res, 400, "INVALID_PERSONNEL_ID", "A valid personnel ID is required.");
    }

    const personnel = await prisma.personnel.findUnique({
      where: { id },
      select: {
        id: true,
        user: { select: { id: true } },
        _count: {
          select: {
            pilotFlights: true,
            crewAssignments: true,
          },
        },
      },
    });

    if (!personnel) {
      return sendError(res, 404, "PERSONNEL_NOT_FOUND", "Personnel record not found.");
    }

    if (
      personnel.user ||
      personnel._count.pilotFlights > 0 ||
      personnel._count.crewAssignments > 0
    ) {
      return sendError(
        res,
        409,
        "PERSONNEL_IN_USE",
        "Personnel assigned to flights or linked to a user account cannot be deleted.",
      );
    }

    await prisma.personnel.delete({ where: { id } });

    return res.status(204).send();
  } catch (error) {
    if (hasPrismaCode(error, "P2003")) {
      return sendError(res, 409, "PERSONNEL_IN_USE", "This personnel record is still in use.");
    }

    next(error);
  }
});

// DELETE /personnel
// Deletes only personnel without flight assignments or linked user accounts.
router.delete("/", requireTrustedOrigin, async (_req, res, next) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const total = await tx.personnel.count();

      const deletion = await tx.personnel.deleteMany({
        where: {
          pilotFlights: { none: {} },
          crewAssignments: { none: {} },
          user: { is: null },
        },
      });

      return {
        deletedCount: deletion.count,
        skippedCount: total - deletion.count,
      };
    });

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
