import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";

import cookieParser from "cookie-parser";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";

import openApiDocument from "./docs/openapi.js";

import healthRouter from "./routes/health.routes.js";
import authRouter from "./routes/auth.routes.js";
import adminUsersRouter from "./routes/admin-users.routes.js";
import aircraftRouter from "./routes/aircraft.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";
import dashboardFlightsRouter from "./routes/dashboard-flights.routes.js";
import flightsRouter from "./routes/flights.routes.js";
import personnelRouter from "./routes/personnel.routes.js";
import { requireSession } from "./middleware/session.middleware.js";
import { requireRole } from "./middleware/require-role.middleware.js";
import reportsRouter from "./routes/reports.routes.js";
import archiveRouter from "./routes/archive.routes.js";
import passengerRouter from "./routes/passenger.routes.js";
import adminSessionsRouter from "./routes/admin-sessions.routes.js";
import adminAuditLogsRouter from "./routes/admin-audit-logs.routes.js";
import adminSystemLogsRouter from "./routes/admin-system-logs.routes.js";
import adminSystemConfigurationRouter from "./routes/admin-system-configuration.routes.js";

import adminMonitoringRouter from "./routes/admin-monitoring.routes.js";
import { performance } from "node:perf_hooks";
import { recordApiRequest } from "./services/monitoring.service.js";

import { randomUUID } from "node:crypto";
import {
  logSystemError,
  logSystemWarn,
} from "./services/system-logger.service.js";

const app = express();

app.disable("x-powered-by");

// HTTP security headers.
app.use(helmet());

// Parse cookies before authentication middleware.
app.use(cookieParser());

// Limit JSON request body size.
app.use(express.json({ limit: "1mb" }));

// Track API requests and record relevant system events.
app.use((req, res, next) => {
  const startedAt = performance.now();
  const requestId = randomUUID();

  res.locals.requestId = requestId;
  res.setHeader("X-Request-ID", requestId);

  res.once("finish", () => {
    const durationMs = performance.now() - startedAt;

    recordApiRequest(durationMs, res.statusCode);

    const logContext = {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
    };

    if (res.statusCode >= 500) {
      if (!res.locals.systemErrorLogged) {
        void logSystemError(
          "HTTP",
          "API request completed with server error",
          logContext,
        );
      }
    } else if (res.statusCode === 403 || res.statusCode === 429) {
      void logSystemWarn(
        "HTTP",
        res.statusCode === 403
          ? "API request denied"
          : "API rate limit exceeded",
        logContext,
      );
    }
  });

  next();
});

// In production, only authenticated SYSTEM_ADMIN users can access API docs.
// In development, docs are available without authentication.
const docsAccess: RequestHandler[] =
  process.env.NODE_ENV === "production"
    ? [requireSession, requireRole("SYSTEM_ADMIN")]
    : [];

// Swagger UI requires inline initialization scripts and styles.
// This relaxed CSP applies only to the documentation routes.
const swaggerUiCsp: RequestHandler = (_req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );

  next();
};

// OpenAPI JSON document.
app.get("/api-docs.json", ...docsAccess, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(openApiDocument);
});

// Interactive Swagger UI.
app.use(
  "/api-docs",
  ...docsAccess,
  swaggerUiCsp,
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument),
);

// Public endpoints.
app.use("/health", healthRouter);
app.use("/auth", authRouter);

// --------------------------------------------------
// SYSTEM ADMINISTRATION
// --------------------------------------------------

// User and role management.
// Only SYSTEM_ADMIN users can manage user accounts.
app.use(
  "/admin/users",
  requireSession,
  requireRole("SYSTEM_ADMIN"),
  adminUsersRouter,
);

app.use(
  "/admin/audit-logs",
  requireSession,
  requireRole("SYSTEM_ADMIN"),
  adminAuditLogsRouter,
);

app.use(
  "/admin/system-configuration",
  requireSession,
  requireRole("SYSTEM_ADMIN"),
  adminSystemConfigurationRouter,
);

app.use(
  "/admin/system-logs",
  requireSession,
  requireRole("SYSTEM_ADMIN"),
  adminSystemLogsRouter,
);

app.use(
  "/admin/monitoring",
  requireSession,
  requireRole("SYSTEM_ADMIN"),
  adminMonitoringRouter,
);

// Session management.
// Only SYSTEM_ADMIN users can view and revoke sessions.
app.use(
  "/admin",
  requireSession,
  requireRole("SYSTEM_ADMIN"),
  adminSessionsRouter,
);
// --------------------------------------------------
// OPERATIONS MANAGEMENT
// --------------------------------------------------

// Aircraft fleet management.
// Accessible by SYSTEM_ADMIN and OPERATIONS_ADMIN.
app.use(
  "/admin/aircraft",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN"),
  aircraftRouter,
);

// Personnel management.
// Accessible by SYSTEM_ADMIN and OPERATIONS_ADMIN.
app.use(
  "/personnel",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN"),
  personnelRouter,
);

// Operational reports.
// Accessible by SYSTEM_ADMIN and OPERATIONS_ADMIN.
app.use(
  "/reports",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN"),
  reportsRouter,
);

// Read-only flight archive.
// Accessible by SYSTEM_ADMIN and OPERATIONS_ADMIN.
app.use(
  "/archive",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN"),
  archiveRouter,
);

// --------------------------------------------------
// FLIGHT OPERATIONS DASHBOARD
// --------------------------------------------------

// Flight management.
// Accessible by SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF.
app.use(
  "/flights",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN", "STAFF"),
  flightsRouter,
);

// Dashboard flight data.
// Accessible by SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF.
app.use(
  "/dashboard/flights",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN", "STAFF"),
  dashboardFlightsRouter,
);

// Main operations dashboard.
// Accessible by SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF.
app.use(
  "/dashboard",
  requireSession,
  requireRole("SYSTEM_ADMIN", "OPERATIONS_ADMIN", "STAFF"),
  dashboardRouter,
);

// --------------------------------------------------
// PASSENGER PORTAL
// --------------------------------------------------

// Passenger flight search and booking.
// Only PASSENGER users can access these endpoints.
app.use(
  "/passenger",
  requireSession,
  requireRole("PASSENGER"),
  passengerRouter,
);

// --------------------------------------------------
// NOT FOUND HANDLER
// --------------------------------------------------

app.use((_req, res) => {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Route not found",
    },
  });
});

// --------------------------------------------------
// GLOBAL ERROR HANDLER
// --------------------------------------------------

const errorHandler: ErrorRequestHandler = (
  error,
  req,
  res,
  next,
) => {
  res.locals.systemErrorLogged = true;

  void logSystemError(
    "API",
    error instanceof Error
      ? error.message
      : "Unhandled API error",
    {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      statusCode: 500,
      metadata: {
        errorName:
          error instanceof Error
            ? error.name
            : "UnknownError",
      },
    },
  );

  if (res.headersSent) {
    next(error);
    return;
  }

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred.",
    },
  });
};

app.use(errorHandler);

export default app;