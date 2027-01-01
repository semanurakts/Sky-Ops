import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import dotenv from "dotenv";

// Load the project environment configuration.
dotenv.config({
  path: resolve(process.cwd(), "../../.env"),
});

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  console.error("TEST_DATABASE_URL is not configured.");
  process.exit(1);
}

let databaseName: string;

try {
  const url = new URL(testDatabaseUrl);
  databaseName = decodeURIComponent(
    url.pathname.replace(/^\/+/, ""),
  );
} catch {
  console.error("TEST_DATABASE_URL is invalid.");
  process.exit(1);
}

// Never allow this test runner to use the development database.
if (databaseName !== "skyops_test") {
  console.error(
    `Unsafe test database: ${databaseName}. Expected skyops_test.`,
  );
  process.exit(1);
}

// Override DATABASE_URL only in this test process.
process.env.DATABASE_URL = testDatabaseUrl;

console.log(`Running Flight API tests against ${databaseName}...`);

const result = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--test",
    "src/routes/flights.routes.test.ts",
  ],
  {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
  },
);

if (result.error) {
  console.error("Failed to start Flight API tests:", result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);