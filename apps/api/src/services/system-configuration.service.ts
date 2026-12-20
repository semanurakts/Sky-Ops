import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

export const SYSTEM_CONFIGURATION_DEFINITIONS = [
  {
    key: "session.timeout_minutes",
    category: "security",
    valueType: "INTEGER",
    defaultValue: 480,
    min: 15,
    max: 1440,
    description:
      "Session lifetime for newly created sessions, in minutes.",
  },
  {
    key: "booking.hold_duration_minutes",
    category: "booking",
    valueType: "INTEGER",
    defaultValue: 15,
    min: 5,
    max: 60,
    description:
      "Seat and booking hold duration for new bookings, in minutes.",
  },
  {
    key: "booking.max_passengers",
    category: "booking",
    valueType: "INTEGER",
    defaultValue: 9,
    min: 1,
    max: 9,
    description:
      "Maximum number of passengers allowed in a single booking.",
  },
] as const;

export type SystemConfigurationKey =
  (typeof SYSTEM_CONFIGURATION_DEFINITIONS)[number]["key"];

export interface SystemConfigurationActor {
  userId: string;
  email: string;
  sessionId: string | null;
}

type ConfigurationValues = Record<SystemConfigurationKey, number>;

const CACHE_TTL_MS = 5_000;

let configurationCache: {
  values: ConfigurationValues;
  expiresAt: number;
} | null = null;

let pendingLoad: Promise<ConfigurationValues> | null = null;

const definitionsByKey = new Map(
  SYSTEM_CONFIGURATION_DEFINITIONS.map((definition) => [
    definition.key,
    definition,
  ]),
);

export function isSystemConfigurationKey(
  value: string,
): value is SystemConfigurationKey {
  return definitionsByKey.has(value as SystemConfigurationKey);
}

export function getSystemConfigurationDefinition(
  key: SystemConfigurationKey,
) {
  return definitionsByKey.get(key)!;
}

function parseStoredInteger(
  key: SystemConfigurationKey,
  value: Prisma.JsonValue,
): number {
  const definition = getSystemConfigurationDefinition(key);

  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < definition.min ||
    value > definition.max
  ) {
    throw new Error(
      `Stored system configuration value is invalid: ${key}`,
    );
  }

  return value;
}

async function loadConfigurationValues(): Promise<ConfigurationValues> {
  const keys = SYSTEM_CONFIGURATION_DEFINITIONS.map(
    (definition) => definition.key,
  );

  const rows = await prisma.systemConfiguration.findMany({
    where: {
      key: {
        in: [...keys],
      },
    },
    select: {
      key: true,
      value: true,
    },
  });

  const rowsByKey = new Map(rows.map((row) => [row.key, row]));
  const values = {} as ConfigurationValues;

  for (const definition of SYSTEM_CONFIGURATION_DEFINITIONS) {
    const row = rowsByKey.get(definition.key);

    if (!row) {
      throw new Error(
        `Required system configuration is missing: ${definition.key}`,
      );
    }

    values[definition.key] = parseStoredInteger(
      definition.key,
      row.value,
    );
  }

  return values;
}

export async function getSystemConfigurationValue(
  key: SystemConfigurationKey,
): Promise<number> {
  if (
    configurationCache &&
    configurationCache.expiresAt > Date.now()
  ) {
    return configurationCache.values[key];
  }

  const pending = pendingLoad ?? loadConfigurationValues();

  pendingLoad = pending;

  try {
    const values = await pending;

    configurationCache = {
      values,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };

    return values[key];
  } finally {
    if (pendingLoad === pending) {
      pendingLoad = null;
    }
  }
}

export function invalidateSystemConfigurationCache(): void {
  configurationCache = null;
  pendingLoad = null;
}

export async function listSystemConfigurations() {
  const rows = await prisma.systemConfiguration.findMany({
    orderBy: [{ category: "asc" }, { key: "asc" }],
  });

  const rowsByKey = new Map(rows.map((row) => [row.key, row]));

  return SYSTEM_CONFIGURATION_DEFINITIONS.map((definition) => {
    const row = rowsByKey.get(definition.key);

    if (!row) {
      throw new Error(
        `Required system configuration is missing: ${definition.key}`,
      );
    }

    return {
      key: definition.key,
      category: definition.category,
      valueType: definition.valueType,
      value: parseStoredInteger(definition.key, row.value),
      description: definition.description,
      min: definition.min,
      max: definition.max,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

type SystemConfigurationTransactionRunner = <T>(
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
  options: { isolationLevel: "Serializable" },
) => Promise<T>;

export async function updateSystemConfiguration(
  input: {
    key: SystemConfigurationKey;
    value: unknown;
    actor: SystemConfigurationActor;
  },
  transactionRunner: SystemConfigurationTransactionRunner = (
    callback,
    options,
  ) => prisma.$transaction(callback, options),
) {
  const definition = getSystemConfigurationDefinition(input.key);

  if (
    typeof input.value !== "number" ||
    !Number.isSafeInteger(input.value) ||
    input.value < definition.min ||
    input.value > definition.max
  ) {
    throw new RangeError(
      `Value for ${input.key} must be an integer between ${definition.min} and ${definition.max}.`,
    );
  }

  const newValue = input.value;

  const result = await transactionRunner(
    async (tx) => {
      const current = await tx.systemConfiguration.findUnique({
        where: { key: input.key },
      });

      if (!current) {
        throw new Error(
          `Required system configuration is missing: ${input.key}`,
        );
      }

      const oldValue = parseStoredInteger(
        input.key,
        current.value,
      );

      if (oldValue === newValue) {
        return {
          changed: false,
          key: input.key,
          oldValue,
          value: newValue,
          updatedAt: current.updatedAt.toISOString(),
        };
      }

      const updated = await tx.systemConfiguration.update({
        where: { key: input.key },
        data: {
          value: newValue,
        },
      });

      await tx.systemConfigurationHistory.create({
        data: {
          configurationKey: input.key,
          oldValue,
          newValue,
          actorUserId: input.actor.userId,
          actorEmail: input.actor.email,
          actorSessionId: input.actor.sessionId,
        },
      });

      return {
        changed: true,
        key: input.key,
        oldValue,
        value: newValue,
        updatedAt: updated.updatedAt.toISOString(),
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );

  invalidateSystemConfigurationCache();

  return result;
}