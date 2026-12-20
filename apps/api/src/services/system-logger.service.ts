
import type {
  Prisma,
  SystemLogLevel,
} from "../generated/prisma/client.js";

import { prisma } from "../lib/prisma.js";

const MAX_STRING_LENGTH = 4000;
const MAX_METADATA_DEPTH = 6;
const MAX_OBJECT_ENTRIES = 50;
const MAX_ARRAY_ITEMS = 50;

const SENSITIVE_KEY_PATTERN =
  /password|passwd|pwd|secret|token|authorization|cookie|api[_-]?key|access[_-]?key|refresh[_-]?token|client[_-]?secret|private[_-]?key|database[_-]?url|connection[_-]?string/i;

function redactSensitiveText(value: string): string {
  let result = value;

  // Redact bearer credentials.
  result = result.replace(
    /\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi,
    "$1 [REDACTED]",
  );

  // Redact credentials represented as key-value pairs.
  result = result.replace(
    /\b(password|passwd|pwd|secret|token|authorization|cookie|api[_-]?key|access[_-]?key|refresh[_-]?token|client[_-]?secret|database[_-]?url|connection[_-]?string)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi,
    "$1$2[REDACTED]",
  );

  // Redact sensitive URL query parameters.
  result = result.replace(
    /([?&](?:token|access_token|refresh_token|api_key|key|secret|password)=)[^&#\s]*/gi,
    "$1[REDACTED]",
  );

  // Redact JWT-like values.
  result = result.replace(
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    "[REDACTED_JWT]",
  );

  // Redact PostgreSQL connection credentials.
  result = result.replace(
    /\b(postgres(?:ql)?:\/\/)[^@\s]+@/gi,
    "$1[REDACTED]@",
  );

  // Redact private key contents.
  result = result.replace(
    /(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g,
    "$1[REDACTED]$2",
  );

  return result.slice(0, MAX_STRING_LENGTH);
}

function sanitizeJsonValue(
  value: unknown,
  seen: WeakSet<object>,
  depth = 0,
): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    return redactSensitiveText(value);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : value.toISOString();
  }

  if (value instanceof Error) {
    return sanitizeJsonValue(
      {
        name: value.name,
        message: value.message,
        stack: value.stack,
      },
      seen,
      depth + 1,
    );
  }

  if (typeof value !== "object") {
    return redactSensitiveText(String(value));
  }

  if (seen.has(value)) {
    return "[Circular]";
  }

  if (depth >= MAX_METADATA_DEPTH) {
    return "[MaxDepth]";
  }

  seen.add(value);

  try {
    if (Array.isArray(value)) {
      const items: Prisma.InputJsonArray = value
        .slice(0, MAX_ARRAY_ITEMS)
        .map((item) =>
          sanitizeJsonValue(item, seen, depth + 1),
        );

      return items;
    }

const output: Record<string, Prisma.InputJsonValue | null> = {};

    for (const [key, item] of Object.entries(value).slice(
      0,
      MAX_OBJECT_ENTRIES,
    )) {
      const safeKey = key.slice(0, 120);

      if (SENSITIVE_KEY_PATTERN.test(safeKey)) {
        output[safeKey] = "[REDACTED]";
        continue;
      }

      output[safeKey] = sanitizeJsonValue(
        item,
        seen,
        depth + 1,
      );
    }

    return output;
  } finally {
    seen.delete(value);
  }
}

function sanitizeMetadata(
  metadata?: Record<string, unknown> | null,
): Prisma.InputJsonObject | undefined {
  if (!metadata) {
    return undefined;
  }

  return sanitizeJsonValue(
    metadata,
    new WeakSet<object>(),
  ) as Prisma.InputJsonObject;
}

function normalizeOptionalText(
  value: string | null | undefined,
  maxLength: number,
): string | undefined {
  if (!value) {
    return undefined;
  }

  return redactSensitiveText(value).slice(0, maxLength);
}

interface SystemLogContext {
  requestId?: string | null;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  durationMs?: number | null;
  metadata?: Record<string, unknown> | null;
}

interface WriteSystemLogInput extends SystemLogContext {
  level: SystemLogLevel;
  source: string;
  message: string;
}

async function writeSystemLog(
  input: WriteSystemLogInput,
): Promise<void> {
  try {
    const statusCode =
      Number.isInteger(input.statusCode) &&
      input.statusCode! >= 100 &&
      input.statusCode! <= 599
        ? input.statusCode
        : undefined;

    const durationMs =
      typeof input.durationMs === "number" &&
      Number.isFinite(input.durationMs) &&
      input.durationMs >= 0
        ? Number(input.durationMs.toFixed(2))
        : undefined;

    await prisma.systemLog.create({
      data: {
        level: input.level,
        source: normalizeOptionalText(input.source, 120) ?? "SYSTEM",
        message: redactSensitiveText(input.message),
        requestId: normalizeOptionalText(input.requestId, 64),
        method: normalizeOptionalText(input.method, 10),
        path: normalizeOptionalText(input.path, 500),
        statusCode,
        durationMs,
        metadata: sanitizeMetadata(input.metadata),
      },
    });
  } catch {
    // Do not call the logger again here.
    // This prevents recursive logging when the database is unavailable.
    try {
      process.stderr.write("SYSTEM_LOG_WRITE_FAILED\n");
    } catch {
      // Logging failure must not interrupt the original application flow.
    }
  }
}

export function logSystemInfo(
  source: string,
  message: string,
  context?: SystemLogContext,
): Promise<void> {
  return writeSystemLog({
    ...context,
    level: "INFO",
    source,
    message,
  });
}

export function logSystemWarn(
  source: string,
  message: string,
  context?: SystemLogContext,
): Promise<void> {
  return writeSystemLog({
    ...context,
    level: "WARN",
    source,
    message,
  });
}

export function logSystemError(
  source: string,
  message: string,
  context?: SystemLogContext,
): Promise<void> {
  return writeSystemLog({
    ...context,
    level: "ERROR",
    source,
    message,
  });
}

const DEFAULT_SYSTEM_LOG_RETENTION_DAYS = 90;
const MAX_SYSTEM_LOG_RETENTION_DAYS = 3650;
const SYSTEM_LOG_CLEANUP_BATCH_SIZE = 500;
const MAX_SYSTEM_LOG_CLEANUP_BATCHES = 10;
const SYSTEM_LOG_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function getSystemLogRetentionDays(): number {
  const configured = process.env.SYSTEM_LOG_RETENTION_DAYS;

  if (!configured || !/^\d+$/.test(configured)) {
    return DEFAULT_SYSTEM_LOG_RETENTION_DAYS;
  }

  const parsed = Number(configured);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_SYSTEM_LOG_RETENTION_DAYS
  ) {
    return DEFAULT_SYSTEM_LOG_RETENTION_DAYS;
  }

  return parsed;
}

interface SystemLogRetentionOptions {
  now?: Date;
  retentionDays?: number;
}

export async function pruneExpiredSystemLogs(
  options: SystemLogRetentionOptions = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const retentionDays =
    options.retentionDays ?? getSystemLogRetentionDays();

  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > MAX_SYSTEM_LOG_RETENTION_DAYS
  ) {
    throw new Error("Invalid system log retention period.");
  }

  if (Number.isNaN(now.getTime())) {
    throw new Error("Invalid system log cleanup date.");
  }

  const cutoff = new Date(
    now.getTime() - retentionDays * 24 * 60 * 60 * 1000,
  );

  let deletedCount = 0;

  for (
    let batch = 0;
    batch < MAX_SYSTEM_LOG_CLEANUP_BATCHES;
    batch++
  ) {
    const expiredRecords = await prisma.systemLog.findMany({
      where: {
        createdAt: { lt: cutoff },
      },
      select: { id: true },
      orderBy: [
        { createdAt: "asc" },
        { id: "asc" },
      ],
      take: SYSTEM_LOG_CLEANUP_BATCH_SIZE,
    });

    if (expiredRecords.length === 0) {
      break;
    }

    const result = await prisma.systemLog.deleteMany({
      where: {
        id: {
          in: expiredRecords.map((record) => record.id),
        },
        createdAt: {
          lt: cutoff,
        },
      },
    });

    deletedCount += result.count;

    if (expiredRecords.length < SYSTEM_LOG_CLEANUP_BATCH_SIZE) {
      break;
    }
  }

  return deletedCount;
}

export function startSystemLogRetentionScheduler(): NodeJS.Timeout {
  const runCleanup = async (): Promise<void> => {
    try {
      const retentionDays = getSystemLogRetentionDays();

      const deletedCount = await pruneExpiredSystemLogs({
        retentionDays,
      });

      if (deletedCount > 0) {
        await logSystemInfo(
          "SYSTEM_LOG_RETENTION",
          "Expired system log records were removed",
          {
            metadata: {
              deletedCount,
              retentionDays,
            },
          },
        );
      }
    } catch {
      try {
        process.stderr.write(
          "SYSTEM_LOG_RETENTION_CLEANUP_FAILED\n",
        );
      } catch {
        // Cleanup failures must not interrupt the API process.
      }
    }
  };

  void runCleanup();

  const timer = setInterval(() => {
    void runCleanup();
  }, SYSTEM_LOG_CLEANUP_INTERVAL_MS);

  timer.unref();

  return timer;
}
