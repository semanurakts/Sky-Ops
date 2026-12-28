import { readFile } from "node:fs/promises";

import { prisma } from "../lib/prisma.js";

interface AirportCatalogCity {
  id: string;
  name: string;
  countryId: string;
}

interface AirportCatalogEntry {
  id: string;
  code: string;
  name: string;
  city: AirportCatalogCity;
}

interface RouteCatalogEntry {
  id: string;
  originCode: string;
  destinationCode: string;
  durationMinutes: number;
  verifiedAt: string;
  source: string;
}

type ExcludedRouteClassification =
  | "NO_DIRECT_SERVICE_IN_REVIEW_WINDOW"
  | "SEASONAL_OUTSIDE_REVIEW_WINDOW"
  | "AIRPORT_CLOSED_TO_SCHEDULED_PASSENGER_TRAFFIC"
  | "SAME_CITY_AIRPORTS";

interface ExcludedRoutePairEntry {
  originCode: string;
  destinationCode: string;
  classification: ExcludedRouteClassification;
  reviewedAt: string;
  reviewWindowStart?: string;
  reviewWindowEnd?: string;
  reason: string;
  source?: string;
}

interface AirportRouteCatalog {
  version: number;
  verifiedAt: string;
  airports: AirportCatalogEntry[];
  routes: RouteCatalogEntry[];
  excludedRoutePairs: ExcludedRoutePairEntry[];
}

function validateCatalog(catalog: AirportRouteCatalog): void {
  if (
    catalog.version !== 1 ||
    !Array.isArray(catalog.airports) ||
    !Array.isArray(catalog.routes) ||
    !Array.isArray(catalog.excludedRoutePairs)
  ) {
    throw new Error("Invalid airport route catalog structure.");
  }

  const airportCodes = new Set<string>();
  const airportIds = new Set<string>();

  for (const airport of catalog.airports) {
    if (
      !airport.id ||
      !/^[A-Z]{3}$/.test(airport.code) ||
      !airport.name ||
      !airport.city?.id ||
      !airport.city.name ||
      !airport.city.countryId
    ) {
      throw new Error(`Invalid airport definition: ${airport.code}`);
    }

    if (
      airportCodes.has(airport.code) ||
      airportIds.has(airport.id)
    ) {
      throw new Error(`Duplicate airport definition: ${airport.code}`);
    }

    airportCodes.add(airport.code);
    airportIds.add(airport.id);
  }

  const routeIds = new Set<string>();
  const routePairs = new Set<string>();

  for (const route of catalog.routes) {
    const pair = `${route.originCode}|${route.destinationCode}`;

    if (
      !route.id ||
      route.id.length > 20 ||
      route.id !== `${route.originCode}-${route.destinationCode}` ||
      route.originCode === route.destinationCode ||
      !Number.isSafeInteger(route.durationMinutes) ||
      route.durationMinutes <= 0 ||
      !route.verifiedAt ||
      !/^https?:\/\//.test(route.source)
    ) {
      throw new Error(`Invalid route definition: ${route.id}`);
    }

    if (routeIds.has(route.id) || routePairs.has(pair)) {
      throw new Error(`Duplicate route definition: ${route.id}`);
    }

    routeIds.add(route.id);
    routePairs.add(pair);
  }

    const allowedClassifications = new Set<string>([
    "NO_DIRECT_SERVICE_IN_REVIEW_WINDOW",
    "SEASONAL_OUTSIDE_REVIEW_WINDOW",
    "AIRPORT_CLOSED_TO_SCHEDULED_PASSENGER_TRAFFIC",
    "SAME_CITY_AIRPORTS",
  ]);

  const excludedPairKeys = new Set<string>();

  for (const excluded of catalog.excludedRoutePairs) {
    const pairKey = [
      excluded.originCode,
      excluded.destinationCode,
    ].sort().join("|");

    if (
      !/^[A-Z]{3}$/.test(excluded.originCode) ||
      !/^[A-Z]{3}$/.test(excluded.destinationCode) ||
      excluded.originCode === excluded.destinationCode ||
      !allowedClassifications.has(excluded.classification) ||
      !excluded.reviewedAt ||
      !excluded.reason?.trim() ||
      Boolean(excluded.reviewWindowStart) !==
        Boolean(excluded.reviewWindowEnd) ||
      (excluded.source &&
        !/^https?:\/\//.test(excluded.source))
    ) {
      throw new Error(
        `Invalid excluded route definition: ${pairKey}`,
      );
    }

    if (excludedPairKeys.has(pairKey)) {
      throw new Error(
        `Duplicate excluded route pair: ${pairKey}`,
      );
    }

    if (
      routePairs.has(
        `${excluded.originCode}|${excluded.destinationCode}`,
      ) ||
      routePairs.has(
        `${excluded.destinationCode}|${excluded.originCode}`,
      )
    ) {
      throw new Error(
        `Route cannot be both active and excluded: ${pairKey}`,
      );
    }

    excludedPairKeys.add(pairKey);
  }
}

async function main(): Promise<void> {
  try {
    const catalogUrl = new URL(
      "../../prisma/seed-data/airport-route-catalog.json",
      import.meta.url,
    );

    const raw = await readFile(catalogUrl, "utf8");
    const catalog = JSON.parse(raw) as AirportRouteCatalog;

    validateCatalog(catalog);

    const dryRun = process.argv.includes("--dry-run");

    await prisma.$transaction(
      async (tx) => {
        const countryIds = [
          ...new Set(
            catalog.airports.map(
              (airport) => airport.city.countryId,
            ),
          ),
        ];

        const countries = await tx.country.findMany({
          where: {
            id: { in: countryIds },
          },
          select: {
            id: true,
          },
        });

        const existingCountryIds = new Set(
          countries.map((country) => country.id),
        );

        for (const countryId of countryIds) {
          if (!existingCountryIds.has(countryId)) {
            throw new Error(
              `Country does not exist: ${countryId}`,
            );
          }
        }

        // Collect unique city definitions.
        const cityMap = new Map<string, AirportCatalogCity>();

        for (const airport of catalog.airports) {
          const city = airport.city;
          const existing = cityMap.get(city.id);

          if (
            existing &&
            (
              existing.name !== city.name ||
              existing.countryId !== city.countryId
            )
          ) {
            throw new Error(
              `Conflicting city definition: ${city.id}`,
            );
          }

          cityMap.set(city.id, city);
        }

        const citiesToCreate: AirportCatalogCity[] = [];

        for (const city of cityMap.values()) {
          const existingById = await tx.city.findUnique({
            where: { id: city.id },
          });

          if (existingById) {
            if (
              existingById.name !== city.name ||
              existingById.countryId !== city.countryId
            ) {
              throw new Error(
                `Existing city conflicts with catalog: ${city.id}`,
              );
            }

            continue;
          }

          const existingByName = await tx.city.findFirst({
            where: {
              name: city.name,
              countryId: city.countryId,
            },
          });

          if (existingByName) {
            throw new Error(
              `City already exists under another ID: ${city.name}`,
            );
          }

          citiesToCreate.push(city);
        }

        // Validate airport IDs and IATA codes.
        const airportsToCreate: AirportCatalogEntry[] = [];

        for (const airport of catalog.airports) {
          const [existingByCode, existingById] =
            await Promise.all([
              tx.airport.findUnique({
                where: { code: airport.code },
              }),
              tx.airport.findUnique({
                where: { id: airport.id },
              }),
            ]);

          if (
            existingById &&
            existingById.code !== airport.code
          ) {
            throw new Error(
              `Airport ID is already used: ${airport.id}`,
            );
          }

          if (
            existingByCode &&
            (
              existingByCode.id !== airport.id ||
              existingByCode.name !== airport.name ||
              existingByCode.cityId !== airport.city.id
            )
          ) {
            throw new Error(
              `Existing airport conflicts with catalog: ${airport.code}`,
            );
          }

          if (!existingByCode) {
            airportsToCreate.push(airport);
          }
        }

        // Build the airport lookup used by route definitions.
const routeCodes = [
  ...new Set([
    ...catalog.routes.flatMap((route) => [
      route.originCode,
      route.destinationCode,
    ]),
    ...catalog.excludedRoutePairs.flatMap((route) => [
      route.originCode,
      route.destinationCode,
    ]),
  ]),
];

        const existingRouteAirports =
          await tx.airport.findMany({
            where: {
              code: { in: routeCodes },
            },
            select: {
              id: true,
              code: true,
              cityId: true,
            },
          });

        const airportLookup = new Map<
          string,
          { id: string; cityId: string }
        >();

        for (const airport of existingRouteAirports) {
          airportLookup.set(airport.code, {
            id: airport.id,
            cityId: airport.cityId,
          });
        }

        // Include airports that will be created in this transaction.
        for (const airport of catalog.airports) {
          airportLookup.set(airport.code, {
            id: airport.id,
            cityId: airport.city.id,
          });
        }

        const routePlans = [];

        for (const route of catalog.routes) {
          const origin = airportLookup.get(route.originCode);
          const destination = airportLookup.get(
            route.destinationCode,
          );

          if (!origin || !destination) {
            throw new Error(
              `Missing airport reference: ${route.id}`,
            );
          }

          if (origin.cityId === destination.cityId) {
            throw new Error(
              `Same-city routes are not allowed: ${route.id}`,
            );
          }

          const compositeKey = {
            originAirportId: origin.id,
            destinationAirportId: destination.id,
          };

          const [existingById, existingByPair] =
            await Promise.all([
              tx.routeDuration.findUnique({
                where: { id: route.id },
              }),
              tx.routeDuration.findUnique({
                where: {
                  originAirportId_destinationAirportId:
                    compositeKey,
                },
              }),
            ]);

          if (
            existingById &&
            (
              existingById.originAirportId !== origin.id ||
              existingById.destinationAirportId !==
                destination.id
            )
          ) {
            throw new Error(
              `Route ID is already used: ${route.id}`,
            );
          }

          if (
            existingByPair &&
            existingByPair.id !== route.id
          ) {
            throw new Error(
              `Route pair already exists with another ID: ${route.id}`,
            );
          }

          routePlans.push({
            route,
            compositeKey,
            existingDuration: existingByPair?.durationMinutes,
          });
        }

                const exclusionPlans: Array<{
          exclusion: ExcludedRoutePairEntry;
          routeIds: string[];
        }> = [];

        for (const exclusion of catalog.excludedRoutePairs) {
          const origin = airportLookup.get(
            exclusion.originCode,
          );

          const destination = airportLookup.get(
            exclusion.destinationCode,
          );

          if (!origin || !destination) {
            throw new Error(
              `Missing airport for excluded pair: ${exclusion.originCode}-${exclusion.destinationCode}`,
            );
          }

          if (
            exclusion.classification === "SAME_CITY_AIRPORTS" &&
            origin.cityId !== destination.cityId
          ) {
            throw new Error(
              `Same-city classification is invalid: ${exclusion.originCode}-${exclusion.destinationCode}`,
            );
          }

          if (
            exclusion.classification ===
              "AIRPORT_CLOSED_TO_SCHEDULED_PASSENGER_TRAFFIC" &&
            exclusion.originCode !== "ADA" &&
            exclusion.destinationCode !== "ADA"
          ) {
            throw new Error(
              `Closed-airport classification is invalid: ${exclusion.originCode}-${exclusion.destinationCode}`,
            );
          }

          const existingRoutes = await tx.routeDuration.findMany({
            where: {
              OR: [
                {
                  originAirportId: origin.id,
                  destinationAirportId: destination.id,
                },
                {
                  originAirportId: destination.id,
                  destinationAirportId: origin.id,
                },
              ],
            },
            select: {
              id: true,
              originAirportId: true,
              destinationAirportId: true,
            },
          });

          const flightReferences = await Promise.all(
            existingRoutes.map(async (route) => ({
              routeId: route.id,
              count: await tx.flight.count({
                where: {
                  originAirportId: route.originAirportId,
                  destinationAirportId: route.destinationAirportId,
                },
              }),
            })),
          );

          const referencedRoutes = flightReferences.filter(
            (route) => route.count > 0,
          );

          if (referencedRoutes.length > 0) {
            throw new Error(
              `Cannot remove routes referenced by flights: ${referencedRoutes
                .map((route) => `${route.routeId} (${route.count})`)
                .join(", ")}`,
            );
          }

          exclusionPlans.push({
            exclusion,
            routeIds: existingRoutes.map((route) => route.id),
          });
        }

        console.log("\nAirport route seed validation passed.");
        console.log("Mode:", dryRun ? "DRY RUN" : "APPLY");
        console.log("New cities:", citiesToCreate.length);
        console.log("New airports:", airportsToCreate.length);
        console.log("Routes checked:", routePlans.length);
                console.log(
          "Excluded route pairs checked:",
          exclusionPlans.length,
        );

        console.log(
          "Existing routes to delete:",
          exclusionPlans.reduce(
            (total, plan) => total + plan.routeIds.length,
            0,
          ),
        );

        if (dryRun) {
          console.log("\nNo database records were changed.");
          return;
        }

        // Create only missing cities and airports.
        for (const city of citiesToCreate) {
          await tx.city.create({
            data: city,
          });
        }

        for (const airport of airportsToCreate) {
          await tx.airport.create({
            data: {
              id: airport.id,
              code: airport.code,
              name: airport.name,
              cityId: airport.city.id,
            },
          });
        }

        // Upsert routes using their unique airport pair.
        for (const plan of routePlans) {
          await tx.routeDuration.upsert({
            where: {
              originAirportId_destinationAirportId:
                plan.compositeKey,
            },
            create: {
              id: plan.route.id,
              ...plan.compositeKey,
              durationMinutes: plan.route.durationMinutes,
            },
            update: {
              durationMinutes: plan.route.durationMinutes,
            },
          });
        }
        let deletedRouteCount = 0;

        for (const plan of exclusionPlans) {
          if (plan.routeIds.length === 0) {
            continue;
          }

          const deleted = await tx.routeDuration.deleteMany({
            where: {
              id: { in: plan.routeIds },
            },
          });

          if (deleted.count !== plan.routeIds.length) {
            throw new Error(
              `Unexpected deletion count for ${plan.exclusion.originCode}-${plan.exclusion.destinationCode}`,
            );
          }

          deletedRouteCount += deleted.count;
        }

        console.log(
          "Excluded routes removed:",
          deletedRouteCount,
        );

        console.log("\nAirport route seed applied successfully.");
      },
      {
        isolationLevel: "Serializable",
      },
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Airport route seed failed:", error);
  process.exitCode = 1;
});