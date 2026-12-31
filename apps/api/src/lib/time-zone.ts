export const APP_TIME_ZONE = "Europe/Istanbul";

export interface IstanbulClock {
  today: string;
  currentMinutes: number;
}

function getPart(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  return parts.find((part) => part.type === type)?.value ?? "";
}

/**
 * Returns the calendar date in the application timezone.
 * Format: YYYY-MM-DD
 */
export function getIstanbulDateOnly(date: Date = new Date()): string {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("A valid date is required.");
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  return [
    getPart(parts, "year"),
    getPart(parts, "month"),
    getPart(parts, "day"),
  ].join("-");
}

/**
 * Returns the current Istanbul calendar date and minutes since midnight.
 */
export function getIstanbulClock(
  date: Date = new Date(),
): IstanbulClock {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("A valid date is required.");
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const today = [
    getPart(parts, "year"),
    getPart(parts, "month"),
    getPart(parts, "day"),
  ].join("-");

  const hour = Number(getPart(parts, "hour"));
  const minute = Number(getPart(parts, "minute"));

  return {
    today,
    currentMinutes: hour * 60 + minute,
  };
}

/**
 * Converts an Istanbul local date and time into a UTC timestamp.
 * Input date: YYYY-MM-DD
 * Input time: HH:mm
 */
export function getIstanbulTimestamp(
  dateOnly: string,
  time: string,
): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    throw new RangeError("Invalid date. Expected YYYY-MM-DD.");
  }

  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new RangeError("Invalid time. Expected HH:mm.");
  }

  const dateCheck = new Date(`${dateOnly}T00:00:00.000Z`);

  if (
    Number.isNaN(dateCheck.getTime()) ||
    dateCheck.toISOString().slice(0, 10) !== dateOnly
  ) {
    throw new RangeError("Invalid calendar date.");
  }

  const [year, month, day] = dateOnly.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);

  // Treat the Istanbul wall-clock components as UTC temporarily.
  const wallClockTimestamp = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    minute,
  );

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(wallClockTimestamp));

  const actualWallClockTimestamp = Date.UTC(
    Number(getPart(parts, "year")),
    Number(getPart(parts, "month")) - 1,
    Number(getPart(parts, "day")),
    Number(getPart(parts, "hour")),
    Number(getPart(parts, "minute")),
  );

  const timestamp =
    wallClockTimestamp -
    (actualWallClockTimestamp - wallClockTimestamp);

  // Verify that the resulting instant represents the requested
  // Istanbul calendar date and time.
  const resultClock = getIstanbulClock(new Date(timestamp));

  if (
    resultClock.today !== dateOnly ||
    resultClock.currentMinutes !== hour * 60 + minute
  ) {
    throw new RangeError(
      "The requested Istanbul local date and time is invalid.",
    );
  }

  return timestamp;
}

/**
 * Converts a Prisma DATE field and an HH:mm departure time
 * into an Istanbul-based UTC timestamp.
 */
export function getIstanbulDepartureTimestamp(
  date: Date,
  time: string,
): number {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("A valid departure date is required.");
  }

  const dateOnly = date.toISOString().slice(0, 10);

  return getIstanbulTimestamp(dateOnly, time);
}