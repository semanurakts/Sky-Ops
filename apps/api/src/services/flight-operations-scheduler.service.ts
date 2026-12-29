import { runFlightOperations } from "./flight-operations.service.js";
import {
  logSystemError,
  logSystemInfo,
} from "./system-logger.service.js";

const FLIGHT_OPERATIONS_INTERVAL_MS = 60_000;

let schedulerTimer: NodeJS.Timeout | null = null;
let executionInProgress = false;

async function runScheduledFlightOperations(): Promise<void> {
  if (executionInProgress) {
    return;
  }

  executionInProgress = true;

  try {
    const result = await runFlightOperations();

    const hasActivity = Object.values(result).some(
      (count) => count > 0,
    );

    if (hasActivity) {
      try {
        await logSystemInfo(
          "FLIGHT_OPERATIONS",
          "Scheduled flight operations completed",
          {
            metadata: { ...result },
          },
        );
      } catch (loggingError) {
        console.error(
          "Failed to log completed flight operations:",
          loggingError,
        );
      }
    }
  } catch (error) {
    const errorName =
      error instanceof Error ? error.name : "UnknownError";

    const errorMessage =
      error instanceof Error ? error.message : String(error);

    console.error(
      "Scheduled flight operations failed:",
      error,
    );

    try {
      await logSystemError(
        "FLIGHT_OPERATIONS",
        "Scheduled flight operations failed",
        {
          metadata: {
            errorName,
            errorMessage,
          },
        },
      );
    } catch (loggingError) {
      console.error(
        "Failed to write flight operations error log:",
        loggingError,
      );
    }
  } finally {
    executionInProgress = false;
  }
}

export function startFlightOperationsScheduler(): NodeJS.Timeout {
  if (schedulerTimer) {
    return schedulerTimer;
  }

  void logSystemInfo(
    "FLIGHT_OPERATIONS",
    "Flight operations scheduler started",
    {
      metadata: {
        intervalMs: FLIGHT_OPERATIONS_INTERVAL_MS,
        timeZone: "Europe/Istanbul",
      },
    },
  ).catch((error) => {
    console.error("Failed to log flight scheduler startup:", error);
  });

  // Run once immediately when the scheduler starts.
  void runScheduledFlightOperations();

  schedulerTimer = setInterval(() => {
    void runScheduledFlightOperations();
  }, FLIGHT_OPERATIONS_INTERVAL_MS);

  schedulerTimer.unref();

  return schedulerTimer;
}

export function stopFlightOperationsScheduler(): void {
  if (!schedulerTimer) {
    return;
  }

  clearInterval(schedulerTimer);
  schedulerTimer = null;
}