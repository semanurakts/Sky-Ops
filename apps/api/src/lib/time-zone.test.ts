import assert from "node:assert/strict";
import test from "node:test";

import {
  getIstanbulClock,
  getIstanbulDateOnly,
  getIstanbulDepartureTimestamp,
  getIstanbulTimestamp,
} from "./time-zone.js";

test("Istanbul noon converts to 09:00 UTC", () => {
  const timestamp = getIstanbulTimestamp("2027-01-01", "12:00");

  assert.equal(
    new Date(timestamp).toISOString(),
    "2027-01-01T09:00:00.000Z",
  );
});

test("Istanbul midnight converts to previous day 21:00 UTC", () => {
  const timestamp = getIstanbulTimestamp("2027-01-01", "00:00");

  assert.equal(
    new Date(timestamp).toISOString(),
    "2026-12-31T21:00:00.000Z",
  );
});

test("Istanbul clock handles midnight correctly", () => {
  const clock = getIstanbulClock(
    new Date("2026-12-31T21:00:00.000Z"),
  );

  assert.deepEqual(clock, {
    today: "2027-01-01",
    currentMinutes: 0,
  });
});

test("Istanbul date-only helper uses Istanbul calendar date", () => {
  assert.equal(
    getIstanbulDateOnly(new Date("2026-12-31T21:00:00.000Z")),
    "2027-01-01",
  );
});

test("Prisma departure date uses Istanbul local time", () => {
  const timestamp = getIstanbulDepartureTimestamp(
    new Date("2027-01-01T00:00:00.000Z"),
    "12:00",
  );

  assert.equal(
    new Date(timestamp).toISOString(),
    "2027-01-01T09:00:00.000Z",
  );
});

test("Invalid calendar dates are rejected", () => {
  assert.throws(
    () => getIstanbulTimestamp("2027-02-30", "12:00"),
    RangeError,
  );
});

test("Invalid departure times are rejected", () => {
  assert.throws(
    () => getIstanbulTimestamp("2027-01-01", "25:00"),
    RangeError,
  );
});