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
      name: "Dashboard",
      description:
        "Operations dashboard data. Requires an authenticated ADMIN or STAFF session.",
    },
    {
      name: "Flights",
      description:
        "Flight schedule management. Requires an authenticated ADMIN or STAFF session.",
    },
    {
  name: "Personnel",
  description:
    "Personnel planning and management. Requires an authenticated ADMIN session.",
},
    {
      name: "Reports",
      description:
        "Operational reports. Requires an authenticated ADMIN session.",
    },
    {
  name: "Archive",
  description:
    "Read-only archived flight records. Requires an authenticated ADMIN session.",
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
        enum: ["ADMIN", "STAFF", "PASSENGER"],
      },
      LoginUser: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          role: { $ref: "#/components/schemas/UserRole" },
          personnelId: {
            type: "string",
            nullable: true,
          },
        },
        required: ["id", "email", "role", "personnelId"],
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
            enum: ["ADMIN", "STAFF", "PASSENGER"],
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
            example: "9876",
          },
          originAirportId: { type: "string", maxLength: 20 },
          destinationAirportId: { type: "string", maxLength: 20 },
          departureDate: { type: "string", format: "date" },
          departureTime: {
            type: "string",
            pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$",
            example: "14:30",
          },
          gate: { type: "string", maxLength: 20 },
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
          "id", "name", "role", "genderId", "lastUpdate",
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

    "/personnel": {
      get: {
        tags: ["Personnel"],
        summary: "List all personnel",
        description: "ADMIN access required. Returns personnel records with gender and current airport information.",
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
          "403": { description: "ADMIN role required" },
        },
      },
      post: {
        tags: ["Personnel"],
        summary: "Create personnel",
        description: "Creates a personnel record. Requires ADMIN access and a trusted Origin header.",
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
          "403": { description: "ADMIN role or trusted Origin required" },
          "409": { description: "Duplicate personnel record" },
        },
      },
      delete: {
        tags: ["Personnel"],
        summary: "Delete all eligible personnel",
        description: "Deletes only personnel without flight assignments or linked user accounts. Returns the number deleted and skipped. Requires ADMIN access and a trusted Origin header.",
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
          "403": { description: "ADMIN role or trusted Origin required" },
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
          "403": { description: "ADMIN role required" },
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
          "403": { description: "ADMIN role or trusted Origin required" },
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
          "403": { description: "ADMIN role or trusted Origin required" },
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
          "403": { description: "ADMIN role required" },
          "404": { description: "Personnel not found" },
        },
      },
    },
        "/archive": {
      get: {
        tags: ["Archive"],
        summary: "List archived flights",
        description:
          "Returns read-only ARRIVED and CANCELLED flights with a departure date more than 30 days before the current UTC date. Results are sorted newest first, paginated at 15 records per page, and can be searched by flight number or route. Requires an authenticated ADMIN session.",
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
          "403": { description: "ADMIN role required" },
          "500": { description: "Internal server error" },
        },
      },
    },
        "/reports/summary": {
      get: {
        tags: ["Reports"],
        summary: "Get operational report summary",
        description:
          "Returns flight performance, personnel fatigue distribution and the five most frequently flown routes. Requires ADMIN access.",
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
            description: "ADMIN role required",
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
    "/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "List user accounts",
        description: "ADMIN access required. Password hashes are never returned.",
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
          "403": { description: "ADMIN role required" },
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
          "403": { description: "ADMIN role or trusted Origin required" },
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
          "403": { description: "ADMIN role required" },
        },
      },
    },
    "/admin/users/{id}/role": {
      patch: {
        tags: ["Admin"],
        summary: "Update a user role",
        description:
          "ADMIN access required. Existing sessions are revoked when the role changes. The last active administrator cannot be demoted.",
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
          "403": { description: "ADMIN role required or self-demotion blocked" },
          "404": { description: "User or personnel not found" },
          "409": { description: "Last administrator or personnel conflict" },
        },
      },
    },
    "/admin/users/{id}/status": {
      patch: {
        tags: ["Admin"],
        summary: "Activate or deactivate a user account",
        description:
          "ADMIN access required. Deactivation revokes active sessions. The last active administrator cannot be deactivated.",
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
          "403": { description: "ADMIN role required or self-deactivation blocked" },
          "404": { description: "User not found" },
          "409": { description: "Last active administrator cannot be deactivated" },
        },
      },
    },
    "/dashboard/overview": {
      get: {
        tags: ["Dashboard"],
        summary: "Get dashboard overview metrics",
        description:
          "Available to authenticated ADMIN and STAFF users only.",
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
              "Authenticated user does not have ADMIN or STAFF role",
          },
        },
      },
    },
    "/dashboard/traffic": {
      get: {
        tags: ["Dashboard"],
        summary: "Get flight traffic data",
        description:
          "Available to authenticated ADMIN and STAFF users only.",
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
              "Authenticated user does not have ADMIN or STAFF role",
          },
        },
      },
    },
    "/dashboard/flights": {
      get: {
        tags: ["Dashboard"],
        summary: "Get paginated flights",
        description:
          "Available to authenticated ADMIN and STAFF users only.",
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
              "Authenticated user does not have ADMIN or STAFF role",
          },
        },
      },
    },
    "/dashboard/flights/{flightId}/crew": {
      get: {
        tags: ["Dashboard"],
        summary: "Get crew details for a flight",
        description:
          "Available to authenticated ADMIN and STAFF users only.",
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
              "Authenticated user does not have ADMIN or STAFF role",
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
          "Available to authenticated ADMIN and STAFF users. Supports search, status, operation and date filters.",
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
          "403": { description: "ADMIN or STAFF role required" },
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
            description: "ADMIN or STAFF role required, or Origin rejected",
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
          "403": { description: "ADMIN or STAFF role required" },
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
            description: "ADMIN or STAFF role required, or Origin rejected",
          },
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
          "403": { description: "ADMIN or STAFF role required" },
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
            description: "ADMIN or STAFF role required, or Origin rejected",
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
            description: "ADMIN or STAFF role required, or Origin rejected",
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
            description: "ADMIN or STAFF role required, or Origin rejected",
          },
          "404": { description: "Flight not found" },
          "409": { description: "Invalid flight status transition" },
        },
      },
    },
  },
};

export default openApiDocument;
