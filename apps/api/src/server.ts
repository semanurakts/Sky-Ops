
import app from "./app.js";
import {
  logSystemError,
  logSystemInfo,
  startSystemLogRetentionScheduler,
} from "./services/system-logger.service.js";

const PORT = Number(process.env.PORT ?? 4000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("Invalid PORT configuration.");
}

const server = app.listen(PORT, () => {
  console.log(`SkyOps API running at http://localhost:${PORT}`);

  void logSystemInfo(
    "SERVER",
    "SkyOps API started successfully",
    {
      metadata: {
        port: PORT,
        environment: process.env.NODE_ENV ?? "development",
      },
    },
  );
  startSystemLogRetentionScheduler();
});

server.on("error", (error) => {
  console.error("Failed to start SkyOps API.");

  void logSystemError(
    "SERVER",
    "Failed to start SkyOps API",
    {
      metadata: {
        errorName: error.name,
        errorCode: "code" in error ? String(error.code) : null,
      },
    },
  );

  process.exitCode = 1;
});
