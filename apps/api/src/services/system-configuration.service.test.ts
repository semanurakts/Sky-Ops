import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "../generated/prisma/client.js";

import {
  SYSTEM_CONFIGURATION_DEFINITIONS,
  isSystemConfigurationKey,
  updateSystemConfiguration,
} from "./system-configuration.service.js";

const actor = {
  userId: "00000000-0000-4000-8000-000000000001",
  email: "admin@example.test",
  sessionId: "00000000-0000-4000-8000-000000000002",
};

const fixedUpdatedAt = new Date("2026-12-20T12:00:00.000Z");

type TransactionRunner = NonNullable<
  Parameters<typeof updateSystemConfiguration>[1]
>;

function createTransactionRunner(currentValue: number) {
  const calls: string[] = [];
  const isolationLevels: string[] = [];

  let updatedValue: number | undefined;
  let historyData:
    | {
        configurationKey: string;
        oldValue: number;
        newValue: number;
        actorUserId: string;
        actorEmail: string;
        actorSessionId: string | null;
      }
    | undefined;

  const tx = {
    systemConfiguration: {
      findUnique: async (_args: unknown) => {
        calls.push("findUnique");

        return {
          key: "session.timeout_minutes",
          value: currentValue,
          updatedAt: fixedUpdatedAt,
        };
      },

      update: async (
        args: {
          where: { key: string };
          data: { value: number };
        },
      ) => {
        calls.push("update");
        updatedValue = args.data.value;

        return {
          key: args.where.key,
          value: args.data.value,
          updatedAt: fixedUpdatedAt,
        };
      },
    },

    systemConfigurationHistory: {
      create: async (
        args: {
          data: {
            configurationKey: string;
            oldValue: number;
            newValue: number;
            actorUserId: string;
            actorEmail: string;
            actorSessionId: string | null;
          };
        },
      ) => {
        calls.push("history.create");
        historyData = args.data;

        return { id: "test-history-id" };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const runner: TransactionRunner = async (callback, options) => {
    isolationLevels.push(options.isolationLevel);
    return callback(tx);
  };

  return {
    runner,
    calls,
    isolationLevels,
    get updatedValue() {
      return updatedValue;
    },
    get historyData() {
      return historyData;
    },
  };
}

test("System configuration allowlist contains exactly three approved settings", () => {
  assert.equal(SYSTEM_CONFIGURATION_DEFINITIONS.length, 3);

  assert.equal(
    isSystemConfigurationKey("session.timeout_minutes"),
    true,
  );

  assert.equal(
    isSystemConfigurationKey("booking.hold_duration_minutes"),
    true,
  );

  assert.equal(
    isSystemConfigurationKey("booking.max_passengers"),
    true,
  );

  assert.equal(
    isSystemConfigurationKey("database.password"),
    false,
  );
});

test("System configuration definitions have the expected defaults and limits", () => {
  assert.deepEqual(
    SYSTEM_CONFIGURATION_DEFINITIONS.map((item) => ({
      key: item.key,
      defaultValue: item.defaultValue,
      min: item.min,
      max: item.max,
    })),
    [
      {
        key: "session.timeout_minutes",
        defaultValue: 480,
        min: 15,
        max: 1440,
      },
      {
        key: "booking.hold_duration_minutes",
        defaultValue: 15,
        min: 5,
        max: 60,
      },
      {
        key: "booking.max_passengers",
        defaultValue: 9,
        min: 1,
        max: 9,
      },
    ],
  );
});

test("A changed configuration value and its history are written in one serializable transaction", async () => {
  const mock = createTransactionRunner(480);

  const result = await updateSystemConfiguration(
    {
      key: "session.timeout_minutes",
      value: 600,
      actor,
    },
    mock.runner,
  );

  assert.deepEqual(mock.calls, [
    "findUnique",
    "update",
    "history.create",
  ]);

  assert.equal(mock.updatedValue, 600);
  assert.equal(mock.isolationLevels[0], "Serializable");

  assert.deepEqual(mock.historyData, {
    configurationKey: "session.timeout_minutes",
    oldValue: 480,
    newValue: 600,
    actorUserId: actor.userId,
    actorEmail: actor.email,
    actorSessionId: actor.sessionId,
  });

  assert.equal(result.changed, true);
  assert.equal(result.oldValue, 480);
  assert.equal(result.value, 600);
});

test("Updating a configuration to its existing value does not create history", async () => {
  const mock = createTransactionRunner(480);

  const result = await updateSystemConfiguration(
    {
      key: "session.timeout_minutes",
      value: 480,
      actor,
    },
    mock.runner,
  );

  assert.deepEqual(mock.calls, ["findUnique"]);
  assert.equal(mock.historyData, undefined);
  assert.equal(result.changed, false);
  assert.equal(result.oldValue, 480);
  assert.equal(result.value, 480);
});

test("Values outside the allowed configuration limits are rejected before a transaction", async () => {
  const invalidInputs = [
    { key: "session.timeout_minutes", value: 14 },
    { key: "session.timeout_minutes", value: 1441 },
    { key: "booking.hold_duration_minutes", value: 4 },
    { key: "booking.hold_duration_minutes", value: 61 },
    { key: "booking.max_passengers", value: 0 },
    { key: "booking.max_passengers", value: 10 },
    { key: "booking.max_passengers", value: 2.5 },
    { key: "booking.max_passengers", value: "5" },
    { key: "booking.max_passengers", value: null },
  ] as const;

  let transactionCalls = 0;

  const runner: TransactionRunner = async (callback, _options) => {
    transactionCalls += 1;

    const unusedTx = {} as Prisma.TransactionClient;

    return callback(unusedTx);
  };

  for (const input of invalidInputs) {
    await assert.rejects(
      () =>
        updateSystemConfiguration(
          {
            key: input.key,
            value: input.value,
            actor,
          },
          runner,
        ),
      RangeError,
    );
  }

  assert.equal(transactionCalls, 0);
});

test("A missing configuration record is rejected", async () => {
  const calls: string[] = [];

  const tx = {
    systemConfiguration: {
      findUnique: async (_args: unknown) => {
        calls.push("findUnique");
        return null;
      },
    },
  } as unknown as Prisma.TransactionClient;

  const runner: TransactionRunner = async (callback) => {
    return callback(tx);
  };

  await assert.rejects(
    () =>
      updateSystemConfiguration(
        {
          key: "session.timeout_minutes",
          value: 600,
          actor,
        },
        runner,
      ),
    /Required system configuration is missing/,
  );

  assert.deepEqual(calls, ["findUnique"]);
});

test("Database errors are propagated without being swallowed", async () => {
  const databaseError = new Error("Simulated database failure");

  const runner: TransactionRunner = async () => {
    throw databaseError;
  };

  await assert.rejects(
    () =>
      updateSystemConfiguration(
        {
          key: "session.timeout_minutes",
          value: 600,
          actor,
        },
        runner,
      ),
    (error: unknown) => error === databaseError,
  );
});