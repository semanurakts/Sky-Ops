const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "SkyOps API",
    version: "1.0.0",
    description:
      "SkyOps airline operations API. Authentication uses server-managed HTTP-only session cookies.",
  },
  servers: [
    {
      url: "/",
      description: "Current SkyOps API host",
    },
  ],
  tags: [
    { name: "Health", description: "API and database health checks" },
    { name: "Authentication", description: "Login, logout and current user" },
    {
  name: "Passenger",
  description:
    "Passenger portal endpoints. Requires an authenticated PASSENGER session.",
},
{
  name: "Admin",
  description: "Administrative user and personnel account management",
},
{
  name: "Sessions",
  description:
    "System administrator session monitoring and revocation. Requires SYSTEM_ADMIN access.",
},
{
  name: "Aircraft",
  description:
    "Aircraft fleet and seat-plan management. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access.",
},
    {
      name: "Dashboard",
      description:
        "Operations dashboard data. Requires an authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF session.",
    },
    {
      name: "Flights",
      description:
        "Flight schedule management. Requires an authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF session.",
    },
    {
  name: "Personnel",
  description:
    "Personnel planning and management. Requires an authenticated SYSTEM_ADMIN or OPERATIONS_ADMIN session.",
},
    {
      name: "Reports",
      description:
        "Operational reports. Requires an authenticated SYSTEM_ADMIN or OPERATIONS_ADMIN session.",
    },
    {
  name: "Archive",
  description:
    "Read-only archived flight records. Requires an authenticated SYSTEM_ADMIN or OPERATIONS_ADMIN session.",
},
  ],
  components: {
    securitySchemes: {
      sessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "skyops_session",
        description:
          "Development session cookie. Production uses the __Host-skyops_session cookie name.",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
            },
            required: ["code", "message"],
          },
        },
        required: ["error"],
      },
      UserRole: {
        type: "string",
        enum: ["SYSTEM_ADMIN", "OPERATIONS_ADMIN", "STAFF", "PASSENGER"],
      },
            LoginUser: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          displayName: {
            type: "string",
            nullable: true,
            maxLength: 160,
          },
          role: { $ref: "#/components/schemas/UserRole" },
          personnelId: {
            type: "string",
            nullable: true,
          },
        },
        required: [
          "id",
          "email",
          "displayName",
          "role",
          "personnelId",
        ],
      },
      CurrentUser: {
        allOf: [
          { $ref: "#/components/schemas/LoginUser" },
          {
            type: "object",
            properties: {
              isActive: { type: "boolean" },
            },
            required: ["isActive"],
          },
        ],
      },
            RegisterRequest: {
        type: "object",
        properties: {
          displayName: {
            type: "string",
            minLength: 2,
            maxLength: 160,
          },
          email: {
            type: "string",
            format: "email",
            maxLength: 254,
          },
          password: {
            type: "string",
            minLength: 12,
            maxLength: 1024,
          },
        },
        required: ["displayName", "email", "password"],
      },
      RegisterResponse: {
        type: "object",
        properties: {
          user: { $ref: "#/components/schemas/LoginUser" },
          expiresAt: { type: "string", format: "date-time" },
        },
        required: ["user", "expiresAt"],
      },
      LoginRequest: {
        type: "object",
        properties: {
          email: {
            type: "string",
            format: "email",
            maxLength: 254,
          },
          password: {
            type: "string",
            minLength: 1,
            maxLength: 1024,
          },
        },
        required: ["email", "password"],
      },
      LoginResponse: {
        type: "object",
        properties: {
          user: { $ref: "#/components/schemas/LoginUser" },
          expiresAt: { type: "string", format: "date-time" },
        },
        required: ["user", "expiresAt"],
      },
      MeResponse: {
        type: "object",
        properties: {
          user: { $ref: "#/components/schemas/CurrentUser" },
          expiresAt: { type: "string", format: "date-time" },
        },
        required: ["user", "expiresAt"],
      },
      HealthResponse: {
        type: "object",
        properties: {
          status: { type: "string", example: "ok" },
          service: { type: "string", example: "skyops-api" },
        },
        required: ["status", "service"],
      },
      DatabaseHealthResponse: {
        type: "object",
        properties: {
          status: { type: "string", example: "ok" },
          database: { type: "string", example: "connected" },
        },
        required: ["status", "database"],
      },
      ApiMonitoringResponse: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["healthy", "degraded"],
          },
          checkedAt: { type: "string", format: "date-time" },
          api: {
            type: "object",
            properties: {
              status: { type: "string", example: "healthy" },
              service: { type: "string", example: "skyops-api" },
              startedAt: { type: "string", format: "date-time" },
              uptimeSeconds: { type: "integer", minimum: 0 },
              totalRequests: { type: "integer", minimum: 0 },
              totalServerErrors: { type: "integer", minimum: 0 },
              averageResponseTimeMs: { type: "number", minimum: 0 },
              lastResponseTimeMs: {
                type: "number",
                nullable: true,
              },
              lastRequestAt: {
                type: "string",
                format: "date-time",
                nullable: true,
              },
            },
            required: [
              "status",
              "service",
              "startedAt",
              "uptimeSeconds",
              "totalRequests",
              "totalServerErrors",
              "averageResponseTimeMs",
              "lastResponseTimeMs",
              "lastRequestAt",
            ],
          },
          database: {
            type: "object",
            properties: {
              status: {
                type: "string",
                enum: ["connected", "disconnected"],
              },
              responseTimeMs: {
                type: "number",
                nullable: true,
              },
            },
            required: ["status", "responseTimeMs"],
          },
          recentErrors: {
            type: "array",
            items: {
              type: "object",
              properties: {
                code: { type: "string" },
                statusCode: { type: "integer" },
                timestamp: { type: "string", format: "date-time" },
              },
              required: ["code", "statusCode", "timestamp"],
            },
          },
        },
        required: [
          "status",
          "checkedAt",
          "api",
          "database",
          "recentErrors",
        ],
      },

      DatabaseMonitoringResponse: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["healthy", "degraded", "unavailable"],
          },
          checkedAt: { type: "string", format: "date-time" },
          database: {
            type: "object",
            properties: {
              status: {
                type: "string",
                enum: ["connected", "disconnected"],
              },
              name: { type: "string", nullable: true },
              postgresVersion: { type: "string", nullable: true },
              databaseSizeBytes: { type: "string", nullable: true },
              totalConnections: { type: "integer", nullable: true },
              activeConnections: { type: "integer", nullable: true },
              maxConnections: { type: "integer", nullable: true },
              responseTimeMs: { type: "number", nullable: true },
            },
            required: [
              "status",
              "name",
              "postgresVersion",
              "databaseSizeBytes",
              "totalConnections",
              "activeConnections",
              "maxConnections",
              "responseTimeMs",
            ],
          },
          migrations: {
            type: "object",
            properties: {
              status: {
                type: "string",
                enum: ["up_to_date", "pending", "failed", "unavailable"],
              },
              localCount: { type: "integer", nullable: true },
              appliedCount: { type: "integer", nullable: true },
              pendingCount: { type: "integer", nullable: true },
              failedCount: { type: "integer", nullable: true },
              rolledBackCount: { type: "integer", nullable: true },
              latestApplied: {
                type: "object",
                nullable: true,
                properties: {
                  name: { type: "string" },
                  finishedAt: { type: "string", format: "date-time" },
                },
                required: ["name", "finishedAt"],
              },
              recent: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    status: {
                      type: "string",
                      enum: ["applied", "failed", "rolled_back"],
                    },
                    startedAt: { type: "string", format: "date-time" },
                    finishedAt: {
                      type: "string",
                      format: "date-time",
                      nullable: true,
                    },
                    appliedStepsCount: { type: "integer" },
                  },
                  required: [
                    "name",
                    "status",
                    "startedAt",
                    "finishedAt",
                    "appliedStepsCount",
                  ],
                },
              },
              error: { type: "string", nullable: true },
            },
            required: [
              "status",
              "localCount",
              "appliedCount",
              "pendingCount",
              "failedCount",
              "rolledBackCount",
              "latestApplied",
              "recent",
              "error",
            ],
          },
          backup: {
            type: "object",
            properties: {
              status: {
                type: "string",
                enum: ["not_configured"],
              },
              message: { type: "string" },
            },
            required: ["status", "message"],
          },
          errors: {
            type: "object",
            properties: {
              database: { type: "string", nullable: true },
              migrations: { type: "string", nullable: true },
            },
            required: ["database", "migrations"],
          },
        },
        required: [
          "status",
          "checkedAt",
          "database",
          "migrations",
          "backup",
          "errors",
        ],
      },

      PilotSummary: {
        type: "object",
        nullable: true,
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          role: { type: "string" },
          genderIcon: { type: "string", nullable: true },
        },
        required: ["id", "name", "role", "genderIcon"],
      },
      FlightSummary: {
        type: "object",
        properties: {
          id: { type: "string" },
          flightNo: { type: "string" },
          route: { type: "string" },
          departureDate: { type: "string", format: "date" },
          departureTime: { type: "string", example: "14:30" },
          gate: { type: "string", nullable: true },
          status: { type: "string" },
          airlineName: { type: "string", nullable: true },
          pilot: { $ref: "#/components/schemas/PilotSummary" },
          crewCount: { type: "integer" },
        },
        required: [
          "id",
          "flightNo",
          "route",
          "departureDate",
          "departureTime",
          "gate",
          "status",
          "airlineName",
          "pilot",
          "crewCount",
        ],
      },
      DashboardOverviewResponse: {
        type: "object",
        properties: {
          generatedAt: { type: "string", format: "date-time" },
          metrics: {
            type: "object",
            properties: {
              totalFlights: { type: "integer" },
              delayedFlights: { type: "integer" },
              riskyPersonnel: { type: "integer" },
              occupiedGates: { type: "integer" },
              gateCapacity: { type: "integer" },
              gateOccupancyPercent: { type: "integer" },
              activeFlights: { type: "integer" },
              densityScore: { type: "number" },
              densityMax: { type: "number" },
            },
          },
          recentFlights: {
            type: "array",
            items: { $ref: "#/components/schemas/FlightSummary" },
          },
        },
        required: ["generatedAt", "metrics", "recentFlights"],
      },
      HourlyTrafficPoint: {
        type: "object",
        properties: {
          hour: { type: "integer", minimum: 0, maximum: 23 },
          label: { type: "string", example: "14:00" },
          count: { type: "integer", minimum: 0 },
        },
        required: ["hour", "label", "count"],
      },
      DailyTrafficPoint: {
        type: "object",
        properties: {
          date: { type: "string", format: "date" },
          count: { type: "integer", minimum: 0 },
        },
        required: ["date", "count"],
      },
      TrafficResponse: {
        type: "object",
        properties: {
          period: {
            type: "string",
            enum: ["today", "week"],
          },
          date: { type: "string", format: "date" },
          data: {
            type: "array",
            items: {
              oneOf: [
                { $ref: "#/components/schemas/HourlyTrafficPoint" },
                { $ref: "#/components/schemas/DailyTrafficPoint" },
              ],
            },
          },
        },
        required: ["period", "date", "data"],
      },
      FlightListResponse: {
        type: "object",
        properties: {
          flights: {
            type: "array",
            items: { $ref: "#/components/schemas/FlightSummary" },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
              hasNext: { type: "boolean" },
              hasPrevious: { type: "boolean" },
            },
            required: [
              "page",
              "pageSize",
              "total",
              "totalPages",
              "hasNext",
              "hasPrevious",
            ],
          },
        },
        required: ["flights", "pagination"],
      },
      CrewMember: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          role: { type: "string" },
          fatiguePoint: { type: "number" },
          status: { type: "string" },
          gender: {
            type: "object",
            nullable: true,
            properties: {
              name: { type: "string" },
              icon: { type: "string", nullable: true },
            },
          },
        },
        required: ["id", "name", "role", "fatiguePoint", "status", "gender"],
      },
      AdminUser: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          role: { $ref: "#/components/schemas/UserRole" },
          isActive: { type: "boolean" },
          personnelId: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          personnel: {
            type: "object",
            nullable: true,
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              role: { type: "string" },
            },
            required: ["id", "name", "role"],
          },
        },
        required: [
          "id",
          "email",
          "role",
          "isActive",
          "personnelId",
          "createdAt",
          "updatedAt",
          "personnel",
        ],
      },
      AdminUsersResponse: {
        type: "object",
        properties: {
          users: {
            type: "array",
            items: { $ref: "#/components/schemas/AdminUser" },
          },
        },
        required: ["users"],
      },
      AdminSession: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          lastSeenAt: { type: "string", format: "date-time" },
          expiresAt: { type: "string", format: "date-time" },
          revokedAt: {
            type: "string",
            format: "date-time",
            nullable: true,
          },
          status: {
            type: "string",
            enum: ["ACTIVE", "EXPIRED", "REVOKED", "INACTIVE"],
          },
          isCurrent: { type: "boolean" },
          user: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              email: { type: "string", format: "email" },
              displayName: { type: "string", nullable: true },
              role: { $ref: "#/components/schemas/UserRole" },
              isActive: { type: "boolean" },
            },
            required: ["id", "email", "displayName", "role", "isActive"],
          },
        },
        required: [
          "id", "userId", "createdAt", "lastSeenAt",
          "expiresAt", "revokedAt", "status", "isCurrent", "user",
        ],
      },
      AdminSessionsResponse: {
        type: "object",
        properties: {
          sessions: {
            type: "array",
            items: { $ref: "#/components/schemas/AdminSession" },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
            },
            required: ["page", "pageSize", "total", "totalPages"],
          },
        },
        required: ["sessions", "pagination"],
      },
      AdminAuditLog: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          actorUserId: { type: "string", format: "uuid" },
          actorEmail: { type: "string", format: "email" },
          actorSessionId: {
            type: "string",
            format: "uuid",
            nullable: true,
          },
          targetUserId: { type: "string", format: "uuid" },
          targetUserEmail: { type: "string", format: "email" },
          action: {
            type: "string",
            enum: [
              "USER_CREATED",
              "USER_ROLE_CHANGED",
              "USER_ACTIVATED",
              "USER_DEACTIVATED",
              "SESSION_REVOKED",
              "USER_SESSIONS_REVOKED",
            ],
          },
          targetType: {
            type: "string",
            enum: ["USER", "SESSION"],
          },
          targetId: { type: "string", format: "uuid" },
          metadata: {
            type: "object",
            nullable: true,
            additionalProperties: true,
          },
          createdAt: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "actorUserId",
          "actorEmail",
          "actorSessionId",
          "targetUserId",
          "targetUserEmail",
          "action",
          "targetType",
          "targetId",
          "metadata",
          "createdAt",
        ],
      },
      AdminAuditLogsResponse: {
        type: "object",
        properties: {
          logs: {
            type: "array",
            items: { $ref: "#/components/schemas/AdminAuditLog" },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
            },
            required: ["page", "pageSize", "total", "totalPages"],
          },
        },
        required: ["logs", "pagination"],
      },

      AdminSystemLog: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          level: {
            type: "string",
            enum: ["INFO", "WARN", "ERROR"],
          },
          source: { type: "string" },
          message: { type: "string" },
          requestId: { type: "string", nullable: true },
          method: { type: "string", nullable: true },
          path: { type: "string", nullable: true },
          statusCode: { type: "integer", nullable: true },
          durationMs: { type: "number", nullable: true },
          metadata: {
            type: "object",
            nullable: true,
            additionalProperties: true,
          },
          createdAt: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "level",
          "source",
          "message",
          "requestId",
          "method",
          "path",
          "statusCode",
          "durationMs",
          "metadata",
          "createdAt",
        ],
      },
      AdminSystemLogsResponse: {
        type: "object",
        properties: {
          logs: {
            type: "array",
            items: {
              $ref: "#/components/schemas/AdminSystemLog",
            },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
            },
            required: ["page", "pageSize", "total", "totalPages"],
          },
        },
        required: ["logs", "pagination"],
      },

      AdminSystemConfiguration: {
        type: "object",
        properties: {
          key: { type: "string" },
          category: { type: "string" },
          valueType: {
            type: "string",
            enum: ["INTEGER"],
          },
          value: { type: "integer" },
          description: { type: "string" },
          min: { type: "integer" },
          max: { type: "integer" },
          updatedAt: { type: "string", format: "date-time" },
        },
        required: [
          "key",
          "category",
          "valueType",
          "value",
          "description",
          "min",
          "max",
          "updatedAt",
        ],
      },

      AdminSystemConfigurationsResponse: {
        type: "object",
        properties: {
          configurations: {
            type: "array",
            items: {
              $ref: "#/components/schemas/AdminSystemConfiguration",
            },
          },
        },
        required: ["configurations"],
      },

      AdminSystemConfigurationUpdateResponse: {
        type: "object",
        properties: {
          configuration: {
            type: "object",
            properties: {
              changed: { type: "boolean" },
              key: { type: "string" },
              oldValue: { type: "integer" },
              value: { type: "integer" },
              updatedAt: { type: "string", format: "date-time" },
            },
            required: [
              "changed",
              "key",
              "oldValue",
              "value",
              "updatedAt",
            ],
          },
        },
        required: ["configuration"],
      },

      AdminSystemConfigurationHistoryEntry: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          configurationKey: { type: "string" },
          oldValue: { type: "integer", nullable: true },
          newValue: { type: "integer" },
          actorUserId: { type: "string", format: "uuid" },
          actorEmail: { type: "string", format: "email" },
          actorSessionId: {
            type: "string",
            format: "uuid",
            nullable: true,
          },
          createdAt: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "configurationKey",
          "oldValue",
          "newValue",
          "actorUserId",
          "actorEmail",
          "actorSessionId",
          "createdAt",
        ],
      },

      AdminSystemConfigurationHistoryResponse: {
        type: "object",
        properties: {
          history: {
            type: "array",
            items: {
              $ref: "#/components/schemas/AdminSystemConfigurationHistoryEntry",
            },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
            },
            required: ["page", "pageSize", "total", "totalPages"],
          },
        },
        required: ["history", "pagination"],
      },

      AdminSessionResponse: {
        type: "object",
        properties: {
          session: { $ref: "#/components/schemas/AdminSession" },
        },
        required: ["session"],
      },
      RevokeSessionResponse: {
        type: "object",
        properties: {
          revoked: { type: "boolean" },
          session: {
            allOf: [{ $ref: "#/components/schemas/AdminSession" }],
            nullable: true,
          },
        },
        required: ["revoked", "session"],
      },
      RevokeUserSessionsResponse: {
        type: "object",
        properties: {
          userId: { type: "string", format: "uuid" },
          revokedCount: { type: "integer" },
          currentSessionPreserved: { type: "boolean" },
        },
        required: ["userId", "revokedCount", "currentSessionPreserved"],
      },
      PersonnelOption: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          role: { type: "string" },
          status: { type: "string" },
        },
        required: ["id", "name", "role", "status"],
      },
      PersonnelOptionsResponse: {
        type: "object",
        properties: {
          personnel: {
            type: "array",
            items: { $ref: "#/components/schemas/PersonnelOption" },
          },
        },
        required: ["personnel"],
      },
      CreateStaffAccountRequest: {
        type: "object",
        properties: {
          email: {
            type: "string",
            format: "email",
            maxLength: 254,
          },
          password: {
            type: "string",
            minLength: 14,
            maxLength: 1024,
          },
          personnelId: { type: "string" },
        },
        required: ["email", "password", "personnelId"],
      },
      UpdateUserRoleRequest: {
        type: "object",
        properties: {
          role: {
            type: "string",
            enum: ["OPERATIONS_ADMIN", "STAFF", "PASSENGER"],
          },
          personnelId: { type: "string" },
        },
        required: ["role"],
      },
      UpdateUserStatusRequest: {
        type: "object",
        properties: {
          isActive: { type: "boolean" },
        },
        required: ["isActive"],
      },
            CabinClass:
        {
          type: "string",
          enum: ["ECONOMY", "BUSINESS", "FIRST"],
        },

      AircraftAirportSummary: {
        type: "object",
        properties: {
          id: { type: "string" },
          code: { type: "string" },
          name: { type: "string" },
        },
        required: ["id", "code", "name"],
      },

      AircraftSeat: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          seatNumber: { type: "string" },
          rowNumber: { type: "integer", minimum: 1, maximum: 999 },
          columnLetter: {
            type: "string",
            pattern: "^[A-Z]{1,2}$",
          },
          cabinClass: {
            $ref: "#/components/schemas/CabinClass",
          },
          isExitRow: { type: "boolean" },
          isExtraLegroom: { type: "boolean" },
        },
        required: [
          "id",
          "seatNumber",
          "rowNumber",
          "columnLetter",
          "cabinClass",
          "isExitRow",
          "isExtraLegroom",
        ],
      },

      AircraftSeatInput: {
        type: "object",
        properties: {
          seatNumber: {
            type: "string",
            description: "Seat number matching rowNumber and columnLetter, e.g. 12A.",
          },
          rowNumber: {
            type: "integer",
            minimum: 1,
            maximum: 999,
          },
          columnLetter: {
            type: "string",
            pattern: "^[A-Za-z]{1,2}$",
          },
          cabinClass: {
            $ref: "#/components/schemas/CabinClass",
          },
          isExitRow: {
            type: "boolean",
            default: false,
          },
          isExtraLegroom: {
            type: "boolean",
            default: false,
          },
        },
        required: [
          "seatNumber",
          "rowNumber",
          "columnLetter",
          "cabinClass",
        ],
      },

      AircraftRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          registration: { type: "string" },
          manufacturer: { type: "string" },
          model: { type: "string" },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          currentAirport: {
            allOf: [
              { $ref: "#/components/schemas/AircraftAirportSummary" },
            ],
            nullable: true,
          },
        },
        required: [
          "id",
          "registration",
          "manufacturer",
          "model",
          "isActive",
          "createdAt",
          "updatedAt",
          "currentAirport",
        ],
      },

      AircraftListItem: {
        allOf: [
          { $ref: "#/components/schemas/AircraftRecord" },
          {
            type: "object",
            properties: {
              _count: {
                type: "object",
                properties: {
                  seats: { type: "integer" },
                  flightAssignments: { type: "integer" },
                },
                required: ["seats", "flightAssignments"],
              },
            },
            required: ["_count"],
          },
        ],
      },

      AircraftListResponse: {
        type: "object",
        properties: {
          aircraft: {
            type: "array",
            items: {
              $ref: "#/components/schemas/AircraftListItem",
            },
          },
        },
        required: ["aircraft"],
      },

      CreateAircraftRequest: {
        type: "object",
        properties: {
          registration: {
            type: "string",
            maxLength: 20,
          },
          manufacturer: {
            type: "string",
            maxLength: 80,
          },
          model: {
            type: "string",
            maxLength: 80,
          },
          currentAirportId: {
            type: "string",
            maxLength: 20,
          },
        },
        required: [
          "registration",
          "manufacturer",
          "model",
          "currentAirportId",
        ],
      },

      AircraftMutationResponse: {
        type: "object",
        properties: {
          aircraft: {
            $ref: "#/components/schemas/AircraftRecord",
          },
        },
        required: ["aircraft"],
      },

      AircraftSeatPlanRequest: {
        type: "object",
        properties: {
          seats: {
            type: "array",
            minItems: 1,
            maxItems: 1000,
            items: {
              $ref: "#/components/schemas/AircraftSeatInput",
            },
          },
        },
        required: ["seats"],
      },

      AircraftSeatPlanRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          registration: { type: "string" },
          manufacturer: { type: "string" },
          model: { type: "string" },
          seats: {
            type: "array",
            items: {
              $ref: "#/components/schemas/AircraftSeat",
            },
          },
        },
        required: [
          "id",
          "registration",
          "manufacturer",
          "model",
          "seats",
        ],
      },

      AircraftSeatPlanResponse: {
        type: "object",
        properties: {
          aircraft: {
            $ref: "#/components/schemas/AircraftSeatPlanRecord",
          },
        },
        required: ["aircraft"],
      },

      AircraftAssignmentRequest: {
        type: "object",
        properties: {
          aircraftId: {
            type: "string",
            format: "uuid",
          },
        },
        required: ["aircraftId"],
      },

      AircraftAssignmentResponse: {
        type: "object",
        properties: {
          assignment: {
            type: "object",
            properties: {
              flightId: { type: "string", maxLength: 20 },
              aircraftId: { type: "string", format: "uuid" },
              registration: { type: "string" },
              seatCount: { type: "integer", minimum: 0 },
            },
            required: [
              "flightId",
              "aircraftId",
              "registration",
              "seatCount",
            ],
          },
        },
        required: ["assignment"],
      },

      FlightFareAmount: {
        oneOf: [
          {
            type: "number",
            minimum: 0,
            maximum: 99999999.99,
            multipleOf: 0.01,
          },
          {
            type: "string",
            pattern: "^(?:0|[1-9]\\d{0,7})(?:\\.\\d{1,2})?$",
          },
        ],
        description:
          "Non-negative amount with at most two decimal places.",
      },

      FlightFareInput: {
        type: "object",
        properties: {
          cabinClass: {
            $ref: "#/components/schemas/CabinClass",
          },
          adultPrice: {
            $ref: "#/components/schemas/FlightFareAmount",
          },
          childPrice: {
            $ref: "#/components/schemas/FlightFareAmount",
          },
          infantPrice: {
            $ref: "#/components/schemas/FlightFareAmount",
          },
        },
        required: [
          "cabinClass",
          "adultPrice",
          "childPrice",
          "infantPrice",
        ],
      },

      UpdateFlightFaresRequest: {
        type: "object",
        properties: {
          currency: {
            type: "string",
            pattern: "^[A-Za-z]{3}$",
            default: "TRY",
            description: "Three-letter currency code. Defaults to TRY.",
          },
          fares: {
            type: "array",
            minItems: 1,
            maxItems: 3,
            description:
              "Each cabin class must appear only once.",
            items: {
              $ref: "#/components/schemas/FlightFareInput",
            },
          },
        },
        required: ["fares"],
      },

      FlightFareRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          cabinClass: {
            $ref: "#/components/schemas/CabinClass",
          },
          adultPrice: {
            type: "string",
            example: "1500.00",
          },
          childPrice: {
            type: "string",
            example: "1100.00",
          },
          infantPrice: {
            type: "string",
            example: "300.00",
          },
          currency: {
            type: "string",
            example: "TRY",
          },
        },
        required: [
          "id",
          "cabinClass",
          "adultPrice",
          "childPrice",
          "infantPrice",
          "currency",
        ],
      },

      FlightFaresResponse: {
        type: "object",
        properties: {
          flightId: { type: "string", maxLength: 20 },
          fares: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FlightFareRecord",
            },
          },
        },
        required: ["flightId", "fares"],
      },
      CrewResponse: {
        type: "object",
        properties: {
          flightId: { type: "string" },
          flightNo: { type: "string" },
          pilot: { $ref: "#/components/schemas/CrewMember" },
          crew: {
            type: "array",
            items: { $ref: "#/components/schemas/CrewMember" },
          },
        },
        required: ["flightId", "flightNo", "pilot", "crew"],
      },
      FlightStatus: {
        type: "string",
        enum: [
          "SCHEDULED",
          "BOARDING",
          "DEPARTED",
          "ARRIVED",
          "DELAYED",
          "CANCELLED",
        ],
      },
      FlightManagementRecord: {
        type: "object",
        properties: {
          id: { type: "string" },
          flightNo: { type: "string" },
          route: { type: "string" },
          departureDate: { type: "string", format: "date" },
          departureTime: {
            type: "string",
            pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$",
          },
          gate: { type: "string", nullable: true },
          status: { $ref: "#/components/schemas/FlightStatus" },
          airlineId: { type: "string", nullable: true },
          originAirportId: { type: "string", nullable: true },
          destinationAirportId: { type: "string", nullable: true },
          pilotId: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "flightNo",
          "route",
          "departureDate",
          "departureTime",
          "gate",
          "status",
          "airlineId",
          "originAirportId",
          "destinationAirportId",
          "pilotId",
          "createdAt",
          "updatedAt",
        ],
      },
      FlightManagementListItem: {
        allOf: [
          { $ref: "#/components/schemas/FlightManagementRecord" },
          {
            type: "object",
            properties: {
              airlineName: { type: "string", nullable: true },
              airlineCode: { type: "string", nullable: true },
              originAirport: {
                type: "object",
                nullable: true,
                properties: {
                  code: { type: "string" },
                  name: { type: "string" },
                },
              },
              destinationAirport: {
                type: "object",
                nullable: true,
                properties: {
                  code: { type: "string" },
                  name: { type: "string" },
                },
              },
              pilot: {
                type: "object",
                nullable: true,
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                },
              },
              crewCount: { type: "integer", minimum: 0 },
            },
            required: [
              "airlineName",
              "airlineCode",
              "originAirport",
              "destinationAirport",
              "pilot",
              "crewCount",
            ],
          },
        ],
      },
      FlightManagementListResponse: {
        type: "object",
        properties: {
          flights: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FlightManagementListItem",
            },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
              hasNext: { type: "boolean" },
              hasPrevious: { type: "boolean" },
            },
            required: [
              "page",
              "pageSize",
              "total",
              "totalPages",
              "hasNext",
              "hasPrevious",
            ],
          },
        },
        required: ["flights", "pagination"],
      },
      FlightManagementDetails: {
        allOf: [
          { $ref: "#/components/schemas/FlightManagementRecord" },
          {
            type: "object",
            properties: {
              airline: {
                type: "object",
                nullable: true,
                properties: {
                  id: { type: "string" },
                  code: { type: "string" },
                  name: { type: "string" },
                },
              },
              originAirport: {
                type: "object",
                nullable: true,
                properties: {
                  id: { type: "string" },
                  code: { type: "string" },
                  name: { type: "string" },
                },
              },
              destinationAirport: {
                type: "object",
                nullable: true,
                properties: {
                  id: { type: "string" },
                  code: { type: "string" },
                  name: { type: "string" },
                },
              },
              pilot: {
                type: "object",
                nullable: true,
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  role: { type: "string" },
                },
              },
              crew: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    role: { type: "string" },
                  },
                  required: ["id", "name", "role"],
                },
              },
            },
            required: [
              "airline",
              "originAirport",
              "destinationAirport",
              "pilot",
              "crew",
            ],
          },
        ],
      },
      FlightInput: {
        type: "object",
        properties: {
          airlineId: { type: "string", maxLength: 20 },
          flightNumber: {
            type: "string",
            pattern: "^\\d{1,4}$",
            minLength: 1,
            maxLength: 4,
            example: "0027",
              description:
    "Enter 1-4 digits. The value is zero-padded to four digits. 0 and 0000 are normalized to 0001.",
          },
          originAirportId: { type: "string", maxLength: 20 },
          destinationAirportId: { type: "string", maxLength: 20 },
          departureDate: { type: "string", format: "date" },
          departureTime: {
            type: "string",
            pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$",
            example: "14:30",
          },
          gate: {
  type: "string",
  pattern: "^[A-Z]-(0[1-9]|[1-9][0-9])$",
  minLength: 4,
  maxLength: 4,
  example: "A-01",
  description: "One uppercase letter followed by a hyphen and a number from 01 to 99.",
},
          pilotId: { type: "string", maxLength: 20 },
          crewIds: {
            type: "array",
            minItems: 2,
            maxItems: 8,
            uniqueItems: true,
            items: { type: "string", maxLength: 20 },
          },
        },
        required: [
          "airlineId",
          "flightNumber",
          "originAirportId",
          "destinationAirportId",
          "departureDate",
          "departureTime",
          "gate",
          "pilotId",
          "crewIds",
        ],
      },
      FlightMutationResponse: {
        type: "object",
        properties: {
          flight: { $ref: "#/components/schemas/FlightManagementRecord" },
        },
        required: ["flight"],
      },
      FlightOptionsResponse: {
        type: "object",
        properties: {
          airlines: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                code: { type: "string" },
                name: { type: "string" },
              },
              required: ["id", "code", "name"],
            },
          },
          airports: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                code: { type: "string" },
                name: { type: "string" },
                city: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                  },
                  required: ["name"],
                },
              },
              required: ["id", "code", "name", "city"],
            },
          },
          pilots: {
            type: "array",
            items: { $ref: "#/components/schemas/FlightPersonnelOption" },
          },
          cabinCrew: {
            type: "array",
            items: { $ref: "#/components/schemas/FlightPersonnelOption" },
          },
          routeDurations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                originAirportId: { type: "string" },
                destinationAirportId: { type: "string" },
                durationMinutes: { type: "integer" },
              },
              required: [
                "originAirportId",
                "destinationAirportId",
                "durationMinutes",
              ],
            },
          },
        },
        required: [
          "airlines",
          "airports",
          "pilots",
          "cabinCrew",
          "routeDurations",
        ],
      },
      FlightPersonnelOption: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          role: { type: "string" },
          status: { type: "string" },
          fatiguePoint: { type: "number" },
          currentAirportId: { type: "string", nullable: true },
          currentLocation: { type: "string", nullable: true },
          currentAirport: {
            type: "object",
            nullable: true,
            properties: {
              code: { type: "string" },
              name: { type: "string" },
            },
          },
        },
        required: [
          "id",
          "name",
          "role",
          "status",
          "fatiguePoint",
          "currentAirportId",
          "currentLocation",
          "currentAirport",
        ],
      },
      UpdateFlightStatusRequest: {
        type: "object",
        properties: {
          status: { $ref: "#/components/schemas/FlightStatus" },
        },
        required: ["status"],
      },

      PersonnelGender: {
        type: "object",
        nullable: true,
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          icon: { type: "string", nullable: true },
        },
      },
      PersonnelManagementRecord: {
        type: "object",
        properties: {
          id: { type: "string" },
          personnelNumber: { type: "integer", minimum: 1, readOnly: true, example: 1, description: "System-assigned sequential personnel number. Returned as an integer; the frontend may format it as P-0001." },
          name: { type: "string" },
          role: { type: "string", enum: ["Pilot", "Kabin Memuru"] },
          genderId: { type: "string", nullable: true },
          lastUpdate: { type: "string", format: "date-time", nullable: true },
          flightHours: { type: "number" },
          dailyFlightHours: { type: "number" },
          fatiguePoint: { type: "number" },
          status: { type: "string" },
          risk: { type: "string", nullable: true },
          currentLocation: { type: "string", nullable: true },
          currentAirportId: { type: "string", nullable: true },
          gender: { $ref: "#/components/schemas/PersonnelGender" },
          currentAirport: {
            type: "object",
            nullable: true,
            properties: {
              id: { type: "string" },
              code: { type: "string" },
              name: { type: "string" },
            },
          },
          _count: {
            type: "object",
            properties: {
              pilotFlights: { type: "integer" },
              crewAssignments: { type: "integer" },
            },
          },
        },
        required: [
          "id", "personnelNumber", "name", "role", "genderId", "lastUpdate",
          "flightHours", "dailyFlightHours", "fatiguePoint",
          "status", "risk", "currentLocation", "currentAirportId",
          "gender", "currentAirport", "_count",
        ],
      },
      PersonnelListResponse: {
        type: "object",
        properties: {
          personnel: {
            type: "array",
            items: { $ref: "#/components/schemas/PersonnelManagementRecord" },
          },
        },
        required: ["personnel"],
      },
      PersonnelMutationResponse: {
        type: "object",
        properties: {
          personnel: { $ref: "#/components/schemas/PersonnelManagementRecord" },
        },
        required: ["personnel"],
      },
      CreatePersonnelRequest: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 2, maxLength: 150 },
          role: {
            type: "string",
            enum: ["Pilot", "Kabin Memuru"],
          },
          genderId: { type: "string", maxLength: 10 },
        },
        required: ["name", "role", "genderId"],
      },
      UpdatePersonnelRequest: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 2, maxLength: 150 },
          role: {
            type: "string",
            enum: ["Pilot", "Kabin Memuru"],
          },
          genderId: { type: "string", maxLength: 10 },
        },
      },
      PersonnelHistoryFlight: {
        type: "object",
        properties: {
          id: { type: "string" },
          flightNo: { type: "string" },
          route: { type: "string" },
          departureDate: { type: "string", format: "date-time" },
          departureTime: { type: "string" },
          status: { type: "string" },
          gate: { type: "string", nullable: true },
          airline: {
            type: "object",
            nullable: true,
            properties: {
              code: { type: "string" },
              name: { type: "string" },
            },
          },
        },
      },
      PersonnelHistoryResponse: {
        type: "object",
        properties: {
          flights: {
            type: "array",
            items: { $ref: "#/components/schemas/PersonnelHistoryFlight" },
          },
        },
        required: ["flights"],
      },
      DeletePersonnelResponse: {
        type: "object",
        properties: {
          deletedCount: { type: "integer" },
          skippedCount: { type: "integer" },
        },
        required: ["deletedCount", "skippedCount"],
      },
            ReportsSummaryResponse: {
        type: "object",
        properties: {
          generatedAt: {
            type: "string",
            format: "date-time",
          },
flightPerformance: {
  type: "object",
  properties: {
    arrived: { type: "integer" },
    ongoing: { type: "integer" },
    delayed: { type: "integer" },
    cancelled: { type: "integer" },
    total: { type: "integer" },
  },
  required: [
    "arrived",
    "ongoing",
    "delayed",
    "cancelled",
    "total",
  ],
},
          personnelFatigue: {
            type: "object",
            properties: {
              rested: { type: "integer" },
              warning: { type: "integer" },
              critical: { type: "integer" },
              total: { type: "integer" },
            },
            required: [
              "rested",
              "warning",
              "critical",
              "total",
            ],
          },
          topRoutes: {
            type: "array",
            maxItems: 5,
            items: {
              type: "object",
              properties: {
                route: { type: "string" },
                count: { type: "integer" },
              },
              required: ["route", "count"],
            },
          },
        },
        required: [
          "generatedAt",
          "flightPerformance",
          "personnelFatigue",
          "topRoutes",
        ],
      },
            PassengerCountryOption: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
        },
        required: ["id", "name"],
      },

      PassengerCityOption: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          country: {
            $ref: "#/components/schemas/PassengerCountryOption",
          },
        },
        required: ["id", "name", "country"],
      },

      PassengerAirportOption: {
        type: "object",
        properties: {
          id: { type: "string" },
          code: { type: "string" },
          name: { type: "string" },
          city: {
            $ref: "#/components/schemas/PassengerCityOption",
          },
        },
        required: ["id", "code", "name", "city"],
      },

      PassengerOptionsResponse: {
        type: "object",
        properties: {
          airports: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerAirportOption",
            },
          },
        },
        required: ["airports"],
      },

      PassengerFlightCity: {
        type: "object",
        properties: {
          name: { type: "string" },
        },
        required: ["name"],
      },

      PassengerFlightAirport: {
        type: "object",
        nullable: true,
        properties: {
          id: { type: "string" },
          code: { type: "string" },
          name: { type: "string" },
          city: {
            $ref: "#/components/schemas/PassengerFlightCity",
          },
        },
        required: ["id", "code", "name", "city"],
      },

      PassengerAirline: {
        type: "object",
        nullable: true,
        properties: {
          name: { type: "string" },
          code: { type: "string" },
        },
        required: ["name", "code"],
      },

            PassengerFlightFare: {
        type: "object",
        properties: {
          cabinClass: {
            type: "string",
            enum: ["ECONOMY", "BUSINESS", "FIRST"],
          },
          adultPrice: {
            type: "string",
            example: "1500.00",
          },
          childPrice: {
            type: "string",
            example: "1100.00",
          },
          infantPrice: {
            type: "string",
            example: "300.00",
          },
          currency: {
            type: "string",
            example: "TRY",
          },
          availableSeats: {
            type: "integer",
            minimum: 0,
          },
        },
        required: [
          "cabinClass",
          "adultPrice",
          "childPrice",
          "infantPrice",
          "currency",
          "availableSeats",
        ],
      },

            PassengerSeatStatus: {
        type: "string",
        enum: ["AVAILABLE", "HELD", "CONFIRMED"],
      },

      PassengerSeat: {
        type: "object",
        properties: {
          flightSeatId: { type: "string", format: "uuid" },
          seatNumber: { type: "string" },
          rowNumber: { type: "integer" },
          columnLetter: { type: "string" },
          cabinClass: {
            type: "string",
            enum: ["ECONOMY", "BUSINESS", "FIRST"],
          },
          isExitRow: { type: "boolean" },
          isExtraLegroom: { type: "boolean" },
          status: {
            $ref: "#/components/schemas/PassengerSeatStatus",
          },
        },
        required: [
          "flightSeatId",
          "seatNumber",
          "rowNumber",
          "columnLetter",
          "cabinClass",
          "isExitRow",
          "isExtraLegroom",
          "status",
        ],
      },

      PassengerSeatMapResponse: {
        type: "object",
        properties: {
          flightId: { type: "string" },
          seats: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerSeat",
            },
          },
          summary: {
            type: "object",
            properties: {
              totalSeats: { type: "integer" },
              availableSeats: { type: "integer" },
              heldSeats: { type: "integer" },
              confirmedSeats: { type: "integer" },
            },
            required: [
              "totalSeats",
              "availableSeats",
              "heldSeats",
              "confirmedSeats",
            ],
          },
        },
        required: ["flightId", "seats", "summary"],
      },

      PassengerFlight: {
        type: "object",
        properties: {
          id: { type: "string" },
          flightNo: { type: "string" },
          route: { type: "string" },
          departureDate: {
            type: "string",
            format: "date",
          },
          departureTime: {
            type: "string",
            pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$",
          },
          status: {
            type: "string",
            enum: ["SCHEDULED", "DELAYED"],
          },
          airline: {
            $ref: "#/components/schemas/PassengerAirline",
          },
          originAirport: {
            $ref: "#/components/schemas/PassengerFlightAirport",
          },
          destinationAirport: {
            $ref: "#/components/schemas/PassengerFlightAirport",
          },
          durationMinutes: {
            type: "integer",
            nullable: true,
            minimum: 0,
          },
                    fares: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerFlightFare",
            },
          },
        },
        required: [
          "id",
          "flightNo",
          "route",
          "departureDate",
          "departureTime",
          "status",
          "airline",
          "originAirport",
          "destinationAirport",
          "durationMinutes",
        ],
      },

      PassengerFlightSearchResponse: {
        type: "object",
        properties: {
          outboundFlights: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerFlight",
            },
          },
          returnFlights: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerFlight",
            },
          },
        },
        required: ["outboundFlights", "returnFlights"],
      },


      PassengerBookingPassengerInput: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["ADULT", "CHILD", "INFANT"],
          },
          firstName: { type: "string", minLength: 1, maxLength: 80 },
          lastName: { type: "string", minLength: 1, maxLength: 80 },
          dateOfBirth: { type: "string", format: "date" },
        },
        required: ["type", "firstName", "lastName", "dateOfBirth"],
      },

      PassengerBookingSeatSelectionInput: {
        type: "object",
        properties: {
          passengerIndex: { type: "integer", minimum: 0 },
          flightSeatId: { type: "string", format: "uuid" },
        },
        required: ["passengerIndex", "flightSeatId"],
      },

      PassengerBookingFlightInput: {
        type: "object",
        properties: {
          flightId: { type: "string", maxLength: 20 },
          legType: {
            type: "string",
            enum: ["OUTBOUND", "RETURN"],
          },
          cabinClass: {
            type: "string",
            enum: ["ECONOMY", "BUSINESS", "FIRST"],
          },
          seats: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingSeatSelectionInput",
            },
          },
        },
        required: ["flightId", "legType", "cabinClass", "seats"],
      },

      PassengerBookingHoldRequest: {
        type: "object",
        properties: {
          contactEmail: {
            type: "string",
            format: "email",
            maxLength: 254,
          },
          contactPhone: {
            type: "string",
            nullable: true,
            maxLength: 30,
          },
          passengers: {
            type: "array",
            minItems: 1,
            maxItems: 9,
            items: {
              $ref: "#/components/schemas/PassengerBookingPassengerInput",
            },
          },
          flights: {
            type: "array",
            minItems: 1,
            maxItems: 2,
            items: {
              $ref: "#/components/schemas/PassengerBookingFlightInput",
            },
          },
        },
        required: ["contactEmail", "passengers", "flights"],
      },

      PassengerBookingPassenger: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          type: {
            type: "string",
            enum: ["ADULT", "CHILD", "INFANT"],
          },
          firstName: { type: "string" },
          lastName: { type: "string" },
          dateOfBirth: { type: "string", format: "date" },
        },
        required: ["id", "type", "firstName", "lastName", "dateOfBirth"],
      },

      PassengerBookingHoldSeat: {
        type: "object",
        properties: {
          passengerIndex: { type: "integer" },
          flightSeatId: { type: "string", format: "uuid" },
        },
        required: ["passengerIndex", "flightSeatId"],
      },

      PassengerBookingHoldFlight: {
        type: "object",
        properties: {
          flightId: { type: "string" },
          flightNo: { type: "string" },
          legType: { type: "string", enum: ["OUTBOUND", "RETURN"] },
          cabinClass: {
            type: "string",
            enum: ["ECONOMY", "BUSINESS", "FIRST"],
          },
          fareAmount: { type: "string", example: "2500.00" },
          seats: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingHoldSeat",
            },
          },
        },
        required: ["flightId", "flightNo", "legType", "cabinClass", "fareAmount", "seats"],
      },

      PassengerBookingHoldRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          bookingReference: { type: "string" },
          status: { type: "string", enum: ["PENDING"] },
          contactEmail: { type: "string", format: "email" },
          contactPhone: { type: "string", nullable: true },
          currency: { type: "string", example: "TRY" },
          totalAmount: { type: "string", example: "2500.00" },
          expiresAt: { type: "string", format: "date-time" },
          passengers: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingPassenger",
            },
          },
          flights: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingHoldFlight",
            },
          },
        },
        required: [
          "id",
          "bookingReference",
          "status",
          "contactEmail",
          "contactPhone",
          "currency",
          "totalAmount",
          "expiresAt",
          "passengers",
          "flights",
        ],
      },

      PassengerBookingHoldResponse: {
        type: "object",
        properties: {
          booking: {
            $ref: "#/components/schemas/PassengerBookingHoldRecord",
          },
        },
        required: ["booking"],
      },

      PassengerPaymentSimulationRequest: {
        type: "object",
        properties: {
          result: {
            type: "string",
            enum: ["SUCCESS", "FAILURE"],
          },
        },
        required: ["result"],
      },

      PassengerPaymentSimulationRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          transactionReference: { type: "string" },
          status: {
            type: "string",
            enum: ["SUCCEEDED", "FAILED"],
          },
          amount: { type: "string", example: "2500.00" },
          currency: { type: "string", example: "TRY" },
          method: { type: "string", enum: ["SIMULATED"] },
        },
        required: [
          "id",
          "transactionReference",
          "status",
          "amount",
          "currency",
          "method",
        ],
      },

      PassengerPaymentSimulationResponse: {
        type: "object",
        properties: {
          simulation: { type: "boolean", enum: [true] },
          bookingId: { type: "string", format: "uuid" },
          bookingStatus: {
            type: "string",
            enum: ["CONFIRMED", "CANCELLED"],
          },
          payment: {
            $ref: "#/components/schemas/PassengerPaymentSimulationRecord",
          },
        },
        required: ["simulation", "bookingId", "bookingStatus", "payment"],
      },

      PassengerBookingAirport: {
        type: "object",
        nullable: true,
        properties: {
          code: { type: "string" },
          name: { type: "string" },
        },
        required: ["code", "name"],
      },

      PassengerBookingSeatRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["HELD", "CONFIRMED", "RELEASED"],
          },
          holdExpiresAt: {
            type: "string",
            format: "date-time",
            nullable: true,
          },
          seatNumber: { type: "string" },
          bookingPassenger: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              firstName: { type: "string" },
              lastName: { type: "string" },
            },
            required: ["id", "firstName", "lastName"],
          },
        },
        required: ["id", "status", "holdExpiresAt", "seatNumber", "bookingPassenger"],
      },

      PassengerBookingFlightRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          legType: { type: "string", enum: ["OUTBOUND", "RETURN"] },
          cabinClass: {
            type: "string",
            enum: ["ECONOMY", "BUSINESS", "FIRST"],
          },
          fareAmount: { type: "string" },
          flight: {
            type: "object",
            properties: {
              id: { type: "string" },
              flightNo: { type: "string" },
              departureDate: { type: "string", format: "date" },
              departureTime: { type: "string" },
              gate: { type: "string", nullable: true },
              status: { type: "string" },
              originAirport: {
                $ref: "#/components/schemas/PassengerBookingAirport",
              },
              destinationAirport: {
                $ref: "#/components/schemas/PassengerBookingAirport",
              },
            },
            required: [
              "id",
              "flightNo",
              "departureDate",
              "departureTime",
              "gate",
              "status",
              "originAirport",
              "destinationAirport",
            ],
          },
          seats: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingSeatRecord",
            },
          },
        },
        required: ["id", "legType", "cabinClass", "fareAmount", "flight", "seats"],
      },

      PassengerBookingPaymentRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          amount: { type: "string" },
          currency: { type: "string" },
          method: { type: "string", enum: ["SIMULATED"] },
          status: { type: "string", enum: ["SUCCEEDED", "FAILED"] },
          transactionReference: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "amount",
          "currency",
          "method",
          "status",
          "transactionReference",
          "createdAt",
        ],
      },

      PassengerBookingRecord: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          bookingReference: { type: "string" },
          status: {
            type: "string",
            enum: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
          },
          contactEmail: { type: "string", format: "email" },
          contactPhone: { type: "string", nullable: true },
          currency: { type: "string" },
          totalAmount: { type: "string" },
          expiresAt: { type: "string", format: "date-time", nullable: true },
          confirmedAt: { type: "string", format: "date-time", nullable: true },
          cancelledAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          passengers: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingPassenger",
            },
          },
          flights: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingFlightRecord",
            },
          },
          payments: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingPaymentRecord",
            },
          },
        },
        required: [
          "id",
          "bookingReference",
          "status",
          "contactEmail",
          "contactPhone",
          "currency",
          "totalAmount",
          "expiresAt",
          "confirmedAt",
          "cancelledAt",
          "createdAt",
          "passengers",
          "flights",
          "payments",
        ],
      },

      PassengerBookingsResponse: {
        type: "object",
        properties: {
          bookings: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PassengerBookingRecord",
            },
          },
        },
        required: ["bookings"],
      },

      ArchiveFlight: {
        type: "object",
        properties: {
          id: { type: "string" },
          flightNo: { type: "string" },
          route: { type: "string" },
          departureDate: { type: "string", format: "date" },
          departureTime: {
            type: "string",
            pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$",
          },
          status: {
            type: "string",
            enum: ["ARRIVED", "CANCELLED"],
          },
          pilot: {
            type: "object",
            nullable: true,
            properties: {
              id: { type: "string" },
              name: { type: "string" },
            },
            required: ["id", "name"],
          },
        },
        required: [
          "id",
          "flightNo",
          "route",
          "departureDate",
          "departureTime",
          "status",
          "pilot",
        ],
      },

      ArchiveListResponse: {
        type: "object",
        properties: {
          flights: {
            type: "array",
            items: {
              $ref: "#/components/schemas/ArchiveFlight",
            },
          },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              pageSize: { type: "integer", example: 15 },
              total: { type: "integer" },
              totalPages: { type: "integer" },
              hasNext: { type: "boolean" },
              hasPrevious: { type: "boolean" },
            },
            required: [
              "page",
              "pageSize",
              "total",
              "totalPages",
              "hasNext",
              "hasPrevious",
            ],
          },
        },
        required: ["flights", "pagination"],
      },
    },
  },
  paths: {
        "/passenger/options": {
      get: {
        tags: ["Passenger"],
        summary: "Get passenger portal options",
        description:
          "Returns available airports with their city and country information. Requires an authenticated PASSENGER session. Operational personnel data is not exposed.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Passenger airport options",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PassengerOptionsResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "PASSENGER role required",
          },
        },
      },
    },

    "/passenger/flights": {
      get: {
        tags: ["Passenger"],
        summary: "Search passenger flights",
        description:
          "Searches future SCHEDULED and DELAYED flights between different cities. Return flights are included when returnDate is supplied. Operational personnel and gate information are not exposed. Requires an authenticated PASSENGER session.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "originAirportId",
            in: "query",
            required: true,
            description: "Departure airport ID",
            schema: {
              type: "string",
              maxLength: 20,
            },
          },
          {
            name: "destinationAirportId",
            in: "query",
            required: true,
            description: "Destination airport ID",
            schema: {
              type: "string",
              maxLength: 20,
            },
          },
          {
            name: "departureDate",
            in: "query",
            required: true,
            description: "Departure date",
            schema: {
              type: "string",
              format: "date",
              example: "2027-01-15",
            },
          },
          {
            name: "returnDate",
            in: "query",
            required: false,
            description: "Optional return date; cannot precede departureDate",
            schema: {
              type: "string",
              format: "date",
              example: "2027-01-20",
            },
          },
        ],
        responses: {
          "200": {
            description: "Outbound and return flight search results",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PassengerFlightSearchResponse",
                },
              },
            },
          },
          "400": {
            description:
              "Missing search fields, invalid route or invalid dates",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "PASSENGER role required",
          },
          "404": {
            description: "One or both airports could not be found",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },

    "/passenger/flights/{flightId}/seats": {
      get: {
        tags: ["Passenger"],
        summary: "Get passenger flight seat map",
        description:
          "Returns the seat map for a bookable future flight, including seat positions, cabin classes, seat features and availability. Expired holds are treated as available. Requires an authenticated PASSENGER session.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "flightId",
            in: "path",
            required: true,
            description: "Flight ID",
            schema: {
              type: "string",
              maxLength: 20,
            },
          },
        ],
        responses: {
          "200": {
            description: "Flight seat map and availability summary",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PassengerSeatMapResponse",
                },
              },
            },
          },
          "400": {
            description: "Invalid flight ID",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "PASSENGER role required",
          },
          "404": {
            description: "Flight not found",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
          "409": {
            description: "Flight is not available for booking",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },


    "/passenger/bookings": {
      get: {
        tags: ["Passenger"],
        summary: "List the authenticated passenger's bookings",
        description:
          "Returns the authenticated passenger's reservations, including passenger details, flights, seats and payment records. Users can only access their own bookings.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Passenger booking history",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PassengerBookingsResponse",
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "PASSENGER role required" },
        },
      },
    },

    "/passenger/bookings/hold": {
      post: {
        tags: ["Passenger"],
        summary: "Create a temporary booking hold",
        description:
          "Creates a pending reservation and temporarily holds the selected seats for 15 minutes. Passenger authentication and a trusted Origin header are required.",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/PassengerBookingHoldRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Booking created and seats temporarily held",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PassengerBookingHoldResponse",
                },
              },
            },
          },
          "400": {
            description: "Invalid passenger, flight, seat or booking details",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "PASSENGER role or trusted Origin required" },
          "404": { description: "Selected flight or seat not found" },
          "409": {
            description: "Flight, fare or selected seat is unavailable",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },

    "/passenger/bookings/{bookingId}/cancel": {
      post: {
        tags: ["Passenger"],
        summary: "Cancel a passenger booking",
        description:
          "Cancels the authenticated passenger's own PENDING or CONFIRMED booking before any associated flight has departed. Releases held and confirmed seats. Existing payment records are preserved; this endpoint does not issue refunds. Requires passenger authentication and a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "bookingId",
            in: "path",
            required: true,
            description: "Booking UUID",
            schema: {
              type: "string",
              format: "uuid",
            },
          },
        ],
        responses: {
          "200": {
            description: "Booking successfully cancelled",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    bookingId: {
                      type: "string",
                      format: "uuid",
                    },
                    bookingStatus: {
                      type: "string",
                      enum: ["CANCELLED"],
                    },
                    cancelledAt: {
                      type: "string",
                      format: "date-time",
                    },
                    releasedSeats: {
                      type: "integer",
                    },
                  },
                  required: [
                    "bookingId",
                    "bookingStatus",
                    "cancelledAt",
                    "releasedSeats",
                  ],
                },
              },
            },
          },
          "400": { description: "Invalid booking ID" },
          "401": { description: "Authentication required" },
          "403": { description: "PASSENGER role or trusted Origin required" },
          "404": { description: "Booking not found or not owned by the passenger" },
          "409": {
            description:
              "Booking is no longer cancellable, a flight has departed, or flight information is unavailable",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },

    "/passenger/bookings/{bookingId}/pay": {
      post: {
        tags: ["Passenger"],
        summary: "Simulate payment for a booking",
        description:
          "Processes a simulated payment result. SUCCESS confirms the booking and held seats. FAILURE cancels the booking and releases the seats. This endpoint does not charge real money and requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "bookingId",
            in: "path",
            required: true,
            description: "Booking UUID",
            schema: {
              type: "string",
              format: "uuid",
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/PassengerPaymentSimulationRequest",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Simulated payment processed",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PassengerPaymentSimulationResponse",
                },
              },
            },
          },
          "400": { description: "Invalid booking ID or payment result" },
          "401": { description: "Authentication required" },
          "403": { description: "PASSENGER role or trusted Origin required" },
          "404": { description: "Booking not found or not owned by the passenger" },
          "409": {
            description: "Booking is expired or no longer payable",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },

    "/personnel": {
      get: {
        tags: ["Personnel"],
        summary: "List all personnel",
        description: "SYSTEM_ADMIN or OPERATIONS_ADMIN access required. Returns personnel records with gender and current airport information.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Personnel list",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PersonnelListResponse",
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required" },
        },
      },
      post: {
        tags: ["Personnel"],
        summary: "Create personnel",
        description: "Creates a personnel record. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access and a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreatePersonnelRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Personnel created",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PersonnelMutationResponse",
                },
              },
            },
          },
          "400": { description: "Invalid name, role or gender" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role or trusted Origin required" },
          "409": { description: "Duplicate personnel record" },
        },
      },
      delete: {
        tags: ["Personnel"],
        summary: "Delete all eligible personnel",
        description: "Deletes only personnel without flight assignments or linked user accounts. Returns the number deleted and skipped. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access and a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Bulk deletion result",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/DeletePersonnelResponse",
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role or trusted Origin required" },
        },
      },
    },
    "/personnel/{id}": {
      get: {
        tags: ["Personnel"],
        summary: "Get personnel details",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", maxLength: 20 },
          },
        ],
        responses: {
          "200": {
            description: "Personnel details",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PersonnelMutationResponse",
                },
              },
            },
          },
          "400": { description: "Invalid personnel ID" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required" },
          "404": { description: "Personnel not found" },
        },
      },
      patch: {
        tags: ["Personnel"],
        summary: "Update personnel",
        description: "Updates personnel information. Role changes are rejected when the person has flight assignments. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", maxLength: 20 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/UpdatePersonnelRequest",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Personnel updated",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PersonnelMutationResponse",
                },
              },
            },
          },
          "400": { description: "Invalid input or empty update" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role or trusted Origin required" },
          "404": { description: "Personnel not found" },
          "409": { description: "Personnel role cannot be changed while assigned to flights" },
        },
      },
      delete: {
        tags: ["Personnel"],
        summary: "Delete personnel",
        description: "Personnel with flight assignments or linked user accounts cannot be deleted. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", maxLength: 20 },
          },
        ],
        responses: {
          "204": { description: "Personnel deleted" },
          "400": { description: "Invalid personnel ID" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role or trusted Origin required" },
          "404": { description: "Personnel not found" },
          "409": { description: "Personnel is assigned to flights or linked to a user account" },
        },
      },
    },
    "/personnel/{id}/history": {
      get: {
        tags: ["Personnel"],
        summary: "Get recent personnel flight history",
        description: "Returns the five most recent flights involving the selected personnel.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", maxLength: 20 },
          },
        ],
        responses: {
          "200": {
            description: "Recent personnel flights",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PersonnelHistoryResponse",
                },
              },
            },
          },
          "400": { description: "Invalid personnel ID" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required" },
          "404": { description: "Personnel not found" },
        },
      },
    },
        "/archive": {
      get: {
        tags: ["Archive"],
        summary: "List archived flights",
        description:
          "Returns read-only ARRIVED and CANCELLED flights with a departure date more than 30 days before the current UTC date. Results are sorted newest first, paginated at 15 records per page, and can be searched by flight number or route. Requires an authenticated SYSTEM_ADMIN or OPERATIONS_ADMIN session.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "page",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              default: 1,
            },
            description: "Page number; page size is fixed at 15.",
          },
          {
            name: "search",
            in: "query",
            required: false,
            schema: {
              type: "string",
              maxLength: 100,
            },
            description: "Case-insensitive search in flight number and route.",
          },
        ],
        responses: {
          "200": {
            description: "Paginated archived flight records",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ArchiveListResponse",
                },
              },
            },
          },
          "400": { description: "Invalid page number or search text" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required" },
          "500": { description: "Internal server error" },
        },
      },
    },
        "/reports/summary": {
      get: {
        tags: ["Reports"],
        summary: "Get operational report summary",
        description:
          "Returns flight performance, personnel fatigue distribution and the five most frequently flown routes. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Operational report summary",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ReportsSummaryResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check API health",
        responses: {
          "200": {
            description: "API is running",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/HealthResponse" },
              },
            },
          },
        },
      },
    },
    "/health/db": {
      get: {
        tags: ["Health"],
        summary: "Check database connectivity",
        responses: {
          "200": {
            description: "Database connection is healthy",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/DatabaseHealthResponse",
                },
              },
            },
          },
          "503": {
            description: "Database is unavailable",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
        "/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Register a passenger account",
        description:
          "Creates a PASSENGER account and starts an authenticated session. Requires a trusted Origin header. Registration attempts are rate limited.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/RegisterRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Passenger account created and session established",
            headers: {
              "Set-Cookie": {
                description: "HTTP-only session cookie",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RegisterResponse",
                },
              },
            },
          },
          "400": { description: "Invalid registration details" },
          "403": { description: "Untrusted request origin" },
          "409": { description: "Email address already registered" },
          "429": { description: "Too many registration attempts" },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Sign in and create a session",
        description:
          "Requires a trusted Origin header. Login attempts are rate limited. The session token is returned only as an HTTP-only cookie.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Login successful",
            headers: {
              "Set-Cookie": {
                description: "HTTP-only session cookie",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LoginResponse" },
              },
            },
          },
          "400": { description: "Invalid request" },
          "401": { description: "Invalid email or password" },
          "403": { description: "Untrusted request origin" },
          "429": { description: "Too many login attempts" },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Authentication"],
        summary: "Get the current authenticated user",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Authenticated user",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/MeResponse" },
              },
            },
          },
          "401": { description: "Missing, expired or invalid session" },
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Authentication"],
        summary: "Revoke the current session",
        description: "Requires a trusted Origin header and an active session.",
        security: [{ sessionCookie: [] }],
        responses: {
          "204": { description: "Session revoked and cookie cleared" },
          "401": { description: "Missing, expired or invalid session" },
          "403": { description: "Untrusted request origin" },
        },
      },
    },

    "/admin/sessions": {
      get: {
        tags: ["Sessions"],
        summary: "List user sessions",
        description:
          "SYSTEM_ADMIN access required. Supports pagination, user filtering and session status filtering. Session tokens and hashes are never exposed.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: ["ACTIVE", "EXPIRED", "REVOKED", "INACTIVE", "ALL"],
              default: "ACTIVE",
            },
          },
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            name: "pageSize",
            in: "query",
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
          {
            name: "userId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Paginated session records",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminSessionsResponse",
                },
              },
            },
          },
          "400": { description: "Invalid filters or pagination" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN role required" },
        },
      },
    },
    "/admin/sessions/{id}": {
      get: {
        tags: ["Sessions"],
        summary: "Get session details",
        description:
          "Returns session metadata and associated user information. Session tokens and hashes are never exposed.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Session details",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminSessionResponse",
                },
              },
            },
          },
          "400": { description: "Invalid session ID" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN role required" },
          "404": { description: "Session not found" },
        },
      },
      delete: {
        tags: ["Sessions"],
        summary: "Revoke a session",
        description:
          "Requires SYSTEM_ADMIN access and a trusted Origin. The current administrator session cannot be revoked.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Session revoked",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RevokeSessionResponse",
                },
              },
            },
          },
          "400": { description: "Invalid session ID" },
          "401": { description: "Authentication required" },
          "403": { description: "Current session protected or untrusted Origin" },
          "404": { description: "Session not found" },
          "409": { description: "Session is not active" },
        },
      },
    },
    "/admin/users/{userId}/sessions": {
      delete: {
        tags: ["Sessions"],
        summary: "Revoke all active sessions for a user",
        description:
          "Requires SYSTEM_ADMIN access and a trusted Origin. The current administrator session is always preserved.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "userId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "User sessions revoked",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RevokeUserSessionsResponse",
                },
              },
            },
          },
          "400": { description: "Invalid user ID" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN role required or untrusted Origin",
          },
          "404": { description: "User not found" },
        },
      },
    },
    "/admin/monitoring/api": {
      get: {
        tags: ["Admin"],
        summary: "Get API monitoring metrics",
        description:
          "Returns API health, uptime, request metrics, database connectivity, response times, and recent service errors. Requires SYSTEM_ADMIN access.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "API and database monitoring metrics",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ApiMonitoringResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN role required",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },

    "/admin/monitoring/database": {
      get: {
        tags: ["Admin"],
        summary: "Get database monitoring details",
        description:
          "Returns PostgreSQL connection and database size metrics, migration status, recent migration history, and backup configuration status. Requires SYSTEM_ADMIN access.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Database monitoring details",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/DatabaseMonitoringResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN role required",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },

    "/admin/system-logs": {
      get: {
        tags: ["Admin"],
        summary: "List system logs",
        description:
          "Read-only system log listing. Requires SYSTEM_ADMIN access. Supports filtering by severity, source, text, HTTP status code and date range. Results are ordered by creation time, newest first. Sensitive values are redacted before persistence.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "level",
            in: "query",
            required: false,
            schema: {
              type: "string",
              enum: ["INFO", "WARN", "ERROR"],
            },
          },
          {
            name: "source",
            in: "query",
            required: false,
            schema: {
              type: "string",
              maxLength: 120,
            },
          },
          {
            name: "search",
            in: "query",
            required: false,
            schema: {
              type: "string",
              maxLength: 200,
            },
          },
          {
            name: "statusCode",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 100,
              maximum: 599,
            },
          },
          {
            name: "from",
            in: "query",
            required: false,
            description: "Inclusive start date and time in ISO 8601 format.",
            schema: {
              type: "string",
              format: "date-time",
            },
          },
          {
            name: "to",
            in: "query",
            required: false,
            description: "Inclusive end date and time in ISO 8601 format.",
            schema: {
              type: "string",
              format: "date-time",
            },
          },
          {
            name: "page",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              default: 1,
            },
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
        ],
        responses: {
          "200": {
            description: "System log records",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminSystemLogsResponse",
                },
              },
            },
          },
          "400": {
            description: "Invalid filter or pagination parameters",
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN role required",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },

    "/admin/system-configuration": {
      get: {
        tags: ["Admin"],
        summary: "List system configuration",
        description:
          "Lists approved, non-secret configuration values. Requires SYSTEM_ADMIN access.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "System configuration values",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminSystemConfigurationsResponse",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN role required",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },

    "/admin/system-configuration/{key}": {
      put: {
        tags: ["Admin"],
        summary: "Update system configuration",
        description:
          "Updates an approved system configuration value. The change and immutable history record are written in one transaction. Requires SYSTEM_ADMIN access.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "key",
            in: "path",
            required: true,
            schema: {
              type: "string",
              enum: [
                "session.timeout_minutes",
                "booking.hold_duration_minutes",
                "booking.max_passengers",
              ],
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  value: { type: "integer" },
                },
                required: ["value"],
              },
              examples: {
                sessionTimeout: {
                  value: { value: 480 },
                },
                bookingHoldDuration: {
                  value: { value: 15 },
                },
                bookingPassengerLimit: {
                  value: { value: 9 },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Configuration updated",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminSystemConfigurationUpdateResponse",
                },
              },
            },
          },
          "400": {
            description: "Invalid configuration value",
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN role required",
          },
          "404": {
            description: "Configuration not found",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },

    "/admin/system-configuration/history": {
      get: {
        tags: ["Admin"],
        summary: "List system configuration history",
        description:
          "Read-only, paginated configuration change history. Requires SYSTEM_ADMIN access.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "key",
            in: "query",
            required: false,
            schema: {
              type: "string",
              enum: [
                "session.timeout_minutes",
                "booking.hold_duration_minutes",
                "booking.max_passengers",
              ],
            },
          },
          {
            name: "page",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              default: 1,
            },
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
        ],
        responses: {
          "200": {
            description: "Configuration change history",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminSystemConfigurationHistoryResponse",
                },
              },
            },
          },
          "400": {
            description: "Invalid filter or pagination parameters",
          },
          "401": {
            description: "Authentication required",
          },
          "403": {
            description: "SYSTEM_ADMIN role required",
          },
          "500": {
            description: "Internal server error",
          },
        },
      },
    },

    "/admin/audit-logs": {
      get: {
        tags: ["Admin"],
        summary: "List audit logs",
        description:
          "Read-only audit log listing. Requires SYSTEM_ADMIN access. Results are ordered by creation time, newest first. Passwords and session tokens are never returned.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "action",
            in: "query",
            required: false,
            schema: {
              type: "string",
              enum: [
                "USER_CREATED",
                "USER_ROLE_CHANGED",
                "USER_ACTIVATED",
                "USER_DEACTIVATED",
                "SESSION_REVOKED",
                "USER_SESSIONS_REVOKED",
              ],
            },
          },
          {
            name: "actorUserId",
            in: "query",
            required: false,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "targetUserId",
            in: "query",
            required: false,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "from",
            in: "query",
            required: false,
            description: "Inclusive start date and time in ISO 8601 format.",
            schema: { type: "string", format: "date-time" },
          },
          {
            name: "to",
            in: "query",
            required: false,
            description: "Inclusive end date and time in ISO 8601 format.",
            schema: { type: "string", format: "date-time" },
          },
          {
            name: "page",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              default: 1,
            },
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
        ],
        responses: {
          "200": {
            description: "Audit log records",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AdminAuditLogsResponse",
                },
              },
            },
          },
          "400": { description: "Invalid filter or pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN role required" },
        },
      },
    },

    "/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "List user accounts",
        description: "SYSTEM_ADMIN access required. Password hashes are never returned.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "User accounts",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AdminUsersResponse" },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN role required" },
        },
      },
      post: {
        tags: ["Admin"],
        summary: "Create a staff account",
        description:
          "Creates a STAFF account linked to an existing unlinked Personnel record. Requires a trusted Origin.",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateStaffAccountRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Staff account created",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    user: { $ref: "#/components/schemas/AdminUser" },
                  },
                  required: ["user"],
                },
              },
            },
          },
          "400": { description: "Invalid request" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN role or trusted Origin required" },
          "404": { description: "Personnel record not found" },
          "409": { description: "Duplicate account or personnel link" },
        },
      },
    },
    "/admin/users/personnel-options": {
      get: {
        tags: ["Admin"],
        summary: "List personnel available for account linking",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Unlinked personnel records",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PersonnelOptionsResponse",
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN role required" },
        },
      },
    },
    "/admin/users/{id}/role": {
      patch: {
        tags: ["Admin"],
        summary: "Update a user role",
        description:
          "SYSTEM_ADMIN access required. Existing sessions are revoked when the role changes. SYSTEM_ADMIN accounts cannot be changed through this endpoint.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/UpdateUserRoleRequest",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "User role updated",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    user: { $ref: "#/components/schemas/AdminUser" },
                  },
                  required: ["user"],
                },
              },
            },
          },
          "400": { description: "Invalid role or personnel assignment" },
          "401": { description: "Authentication required" },
          "403": {
            description:
              "SYSTEM_ADMIN role required. Self-role changes are forbidden, and SYSTEM_ADMIN accounts are protected.",
          },
          "404": { description: "User or personnel not found" },
          "409": { description: "Personnel assignment conflict" },
        },
      },
    },
    "/admin/users/{id}/status": {
      patch: {
        tags: ["Admin"],
        summary: "Activate or deactivate a user account",
        description:
          "SYSTEM_ADMIN access required. Deactivation revokes active sessions. SYSTEM_ADMIN accounts cannot be activated or deactivated through this endpoint.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/UpdateUserStatusRequest",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Account status updated",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    user: { $ref: "#/components/schemas/AdminUser" },
                  },
                  required: ["user"],
                },
              },
            },
          },
          "400": { description: "Invalid status value" },
          "401": { description: "Authentication required" },
          "403": {
            description:
              "SYSTEM_ADMIN role required. Self-deactivation is forbidden, and SYSTEM_ADMIN account status cannot be changed.",
          },
          "404": { description: "User not found" },
          "409": { description: "Account status conflict" },
        },
      },
    },
        "/admin/aircraft": {
      get: {
        tags: ["Aircraft"],
        summary: "List aircraft",
        description:
          "Returns the aircraft fleet with current airport, seat count and flight assignment count. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Aircraft fleet",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AircraftListResponse",
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required" },
          "500": { description: "Internal server error" },
        },
      },
      post: {
        tags: ["Aircraft"],
        summary: "Create an aircraft",
        description:
          "Creates an aircraft and assigns its current airport. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access and a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateAircraftRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Aircraft created",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AircraftMutationResponse",
                },
              },
            },
          },
          "400": { description: "Invalid body or aircraft fields" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role or trusted Origin required",
          },
          "409": { description: "Aircraft registration already exists" },
          "422": { description: "Selected current airport does not exist" },
          "500": { description: "Internal server error" },
        },
      },
    },

    "/admin/aircraft/{id}/seats": {
      get: {
        tags: ["Aircraft"],
        summary: "Get an aircraft seat plan",
        description:
          "Returns the aircraft details and its complete seat plan. Requires SYSTEM_ADMIN or OPERATIONS_ADMIN access.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Aircraft UUID",
            schema: {
              type: "string",
              format: "uuid",
            },
          },
        ],
        responses: {
          "200": {
            description: "Aircraft seat plan",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AircraftSeatPlanResponse",
                },
              },
            },
          },
          "400": { description: "Invalid aircraft ID" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role required" },
          "404": { description: "Aircraft not found" },
          "500": { description: "Internal server error" },
        },
      },
      put: {
        tags: ["Aircraft"],
        summary: "Replace an aircraft seat plan",
        description:
          "Replaces the complete seat plan. Changes are blocked after the aircraft has been assigned to a flight. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Aircraft UUID",
            schema: {
              type: "string",
              format: "uuid",
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/AircraftSeatPlanRequest",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Aircraft seat plan updated",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AircraftSeatPlanResponse",
                },
              },
            },
          },
          "400": { description: "Invalid aircraft ID or seat plan" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN or OPERATIONS_ADMIN role or trusted Origin required",
          },
          "404": { description: "Aircraft not found" },
          "409": {
            description: "Seat plan is locked, contains duplicate seats, or an update conflict occurred",
          },
          "500": { description: "Internal server error" },
        },
      },
    },
    "/dashboard/overview": {
      get: {
        tags: ["Dashboard"],
        summary: "Get dashboard overview metrics",
        description:
          "Available to authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF users only.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Dashboard overview",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/DashboardOverviewResponse",
                },
              },
            },
          },
          "401": {
            description: "Missing, expired or invalid session",
          },
          "403": {
            description:
              "Authenticated user does not have SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role",
          },
        },
      },
    },
    "/dashboard/traffic": {
      get: {
        tags: ["Dashboard"],
        summary: "Get flight traffic data",
        description:
          "Available to authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF users only.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "period",
            in: "query",
            required: false,
            schema: {
              type: "string",
              enum: ["today", "week"],
              default: "today",
            },
          },
          {
            name: "date",
            in: "query",
            required: false,
            schema: {
              type: "string",
              format: "date",
            },
            description: "Date in YYYY-MM-DD format; defaults to current UTC date.",
          },
        ],
        responses: {
          "200": {
            description: "Hourly or daily traffic data",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/TrafficResponse" },
              },
            },
          },
          "400": { description: "Invalid period or date" },
          "401": {
            description: "Missing, expired or invalid session",
          },
          "403": {
            description:
              "Authenticated user does not have SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role",
          },
        },
      },
    },
    "/dashboard/flights": {
      get: {
        tags: ["Dashboard"],
        summary: "Get paginated flights",
        description:
          "Available to authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF users only.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            name: "pageSize",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 50, default: 10 },
          },
          {
            name: "includeArchived",
            in: "query",
            schema: { type: "boolean", default: false },
          },
        ],
        responses: {
          "200": {
            description: "Paginated flight list",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightListResponse" },
              },
            },
          },
          "400": { description: "Invalid pagination parameters" },
          "401": {
            description: "Missing, expired or invalid session",
          },
          "403": {
            description:
              "Authenticated user does not have SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role",
          },
        },
      },
    },
    "/dashboard/flights/{flightId}/crew": {
      get: {
        tags: ["Dashboard"],
        summary: "Get crew details for a flight",
        description:
          "Available to authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF users only.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "flightId",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            description: "Flight and crew details",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CrewResponse" },
              },
            },
          },
          "401": {
            description: "Missing, expired or invalid session",
          },
          "403": {
            description:
              "Authenticated user does not have SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role",
          },
          "404": { description: "Flight not found" },
        },
      },
    },

    "/flights": {
      get: {
        tags: ["Flights"],
        summary: "List and filter flights",
        description:
          "Available to authenticated SYSTEM_ADMIN, OPERATIONS_ADMIN and STAFF users. Supports search, status, operation and date filters.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            name: "pageSize",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 50, default: 10 },
          },
          {
            name: "operation",
            in: "query",
            schema: {
              type: "string",
              enum: ["all", "active", "completed"],
              default: "all",
            },
          },
          {
            name: "search",
            in: "query",
            schema: { type: "string" },
          },
          {
            name: "status",
            in: "query",
            schema: { $ref: "#/components/schemas/FlightStatus" },
          },
          {
            name: "dateFrom",
            in: "query",
            schema: { type: "string", format: "date" },
          },
          {
            name: "dateTo",
            in: "query",
            schema: { type: "string", format: "date" },
          },
        ],
        responses: {
          "200": {
            description: "Paginated flight management list",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FlightManagementListResponse",
                },
              },
            },
          },
          "400": { description: "Invalid filter or pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required" },
        },
      },
      post: {
        tags: ["Flights"],
        summary: "Create a flight",
        description:
          "Creates a scheduled flight. Requires a trusted Origin header. Validates flight number, route, gate and personnel scheduling conflicts.",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/FlightInput" },
            },
          },
        },
        responses: {
          "201": {
            description: "Flight created",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightMutationResponse" },
              },
            },
          },
          "400": { description: "Invalid flight input" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
          "409": {
            description: "Flight number, gate, personnel or schedule conflict",
          },
          "422": {
            description: "Invalid reference, personnel role or route",
          },
        },
      },
    },
    "/flights/options": {
      get: {
        tags: ["Flights"],
        summary: "Get flight form options",
        description:
          "Returns airlines, airports, pilots, cabin crew and configured route durations.",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": {
            description: "Flight form selection options",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightOptionsResponse" },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required" },
        },
      },
    },


    "/flights/operations/run": {
      post: {
        tags: ["Flights"],
        summary: "Run flight initialization operations",
        description:
          "Applies personnel fatigue decay and automatically marks eligible flights as arrived. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["today", "currentMinutes"],
                properties: {
                  today: {
                    type: "string",
                    format: "date",
                    example: "2026-12-01",
                  },
                  currentMinutes: {
                    type: "integer",
                    minimum: 0,
                    maximum: 1439,
                    example: 780,
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Flight operations completed",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    decayedPersonnel: { type: "integer" },
                    automaticallyArrivedFlights: { type: "integer" },
                  },
                  required: [
                    "decayedPersonnel",
                    "automaticallyArrivedFlights",
                  ],
                },
              },
            },
          },
          "400": {
            description: "Invalid request body or local clock values",
          },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
        },
      },
    },
    "/flights/{id}/aircraft": {
      post: {
        tags: ["Flights"],
        summary: "Assign an aircraft to a flight",
        description:
          "Assigns an aircraft to a future scheduled or delayed flight and creates its seat inventory. The aircraft must be active, have a seat plan and satisfy aircraft location and schedule constraints. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Flight ID",
            schema: {
              type: "string",
              maxLength: 20,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/AircraftAssignmentRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Aircraft assigned and flight seat inventory created",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/AircraftAssignmentResponse",
                },
              },
            },
          },
          "400": {
            description: "Invalid flight ID, request body or aircraft ID",
          },
          "401": { description: "Authentication required" },
          "403": {
            description:
              "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
          "404": { description: "Flight or aircraft not found" },
          "409": {
            description:
              "Flight is locked, aircraft is inactive or already assigned, seat plan is missing, or aircraft location/schedule conflicts exist",
          },
          "422": {
            description:
              "Flight route is invalid or no valid route duration is configured",
          },
          "500": { description: "Internal server error" },
        },
      },
    },

    "/flights/{id}/fares": {
      get: {
        tags: ["Flights"],
        summary: "Get flight fares",
        description:
          "Returns the fare table for a flight, ordered by cabin class.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Flight ID",
            schema: {
              type: "string",
              maxLength: 20,
            },
          },
        ],
        responses: {
          "200": {
            description: "Flight fare table",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FlightFaresResponse",
                },
              },
            },
          },
          "400": { description: "Invalid flight ID" },
          "401": { description: "Authentication required" },
          "403": {
            description:
              "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required",
          },
          "404": { description: "Flight not found" },
          "500": { description: "Internal server error" },
        },
      },
      put: {
        tags: ["Flights"],
        summary: "Replace flight fares",
        description:
          "Replaces the complete fare table for a future scheduled or delayed flight. Fare changes are blocked while confirmed bookings or unexpired pending bookings exist. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Flight ID",
            schema: {
              type: "string",
              maxLength: 20,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/UpdateFlightFaresRequest",
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Flight fares updated",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FlightFaresResponse",
                },
              },
            },
          },
          "400": {
            description:
              "Invalid flight ID, currency, fare list, cabin class or fare amount",
          },
          "401": { description: "Authentication required" },
          "403": {
            description:
              "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
          "404": { description: "Flight not found" },
          "409": {
            description:
              "Flight is locked, active bookings exist, or a concurrent modification conflict occurred",
          },
          "500": { description: "Internal server error" },
        },
      },
    },
    "/flights/{id}": {
      get: {
        tags: ["Flights"],
        summary: "Get flight details",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            description: "Flight details including assigned personnel",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightManagementDetails" },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required" },
          "404": { description: "Flight not found" },
        },
      },
      put: {
        tags: ["Flights"],
        summary: "Update a scheduled flight",
        description:
          "Updates flight details and crew assignments. Completed, cancelled, departed or past flights cannot be edited. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/FlightInput" },
            },
          },
        },
        responses: {
          "200": {
            description: "Flight updated",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightMutationResponse" },
              },
            },
          },
          "400": { description: "Invalid flight input" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
          "404": { description: "Flight not found" },
          "409": {
            description: "Flight is locked or a scheduling conflict exists",
          },
          "422": {
            description: "Invalid airline, airport, route or personnel reference",
          },
        },
      },
      delete: {
        tags: ["Flights"],
        summary: "Delete a scheduled flight",
        description:
          "Deletes an editable future flight. Completed, cancelled, departed or past flights cannot be deleted. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "204": { description: "Flight deleted successfully" },
          "400": { description: "Invalid flight ID" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
          "404": { description: "Flight not found" },
          "409": { description: "Flight is locked and cannot be deleted" },
        },
      },
    },

    "/flights/{id}/status": {
      patch: {
        tags: ["Flights"],
        summary: "Update flight status",
        description:
          "Changes the flight status using the allowed status transition rules. Requires a trusted Origin header.",
        security: [{ sessionCookie: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateFlightStatusRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Flight status updated",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightMutationResponse" },
              },
            },
          },
          "400": { description: "Invalid flight ID or status" },
          "401": { description: "Authentication required" },
          "403": {
            description: "SYSTEM_ADMIN, OPERATIONS_ADMIN or STAFF role required, or Origin rejected",
          },
          "404": { description: "Flight not found" },
          "409": { description: "Invalid flight status transition" },
        },
      },
    },
  },
};

export default openApiDocument;
