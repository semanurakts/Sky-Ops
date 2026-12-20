
export interface DatabaseMonitoringResponse {
  status: "healthy" | "degraded" | "unavailable";
  checkedAt: string;

  database: {
    status: "connected" | "disconnected";
    name: string | null;
    postgresVersion: string | null;
    databaseSizeBytes: string | null;
    totalConnections: number | null;
    activeConnections: number | null;
    maxConnections: number | null;
    responseTimeMs: number | null;
  };

  migrations: {
    status: "up_to_date" | "pending" | "failed" | "unavailable";
    localCount: number | null;
    appliedCount: number | null;
    pendingCount: number | null;
    failedCount: number | null;
    rolledBackCount: number | null;

    latestApplied: {
      name: string;
      finishedAt: string;
    } | null;

    recent: Array<{
      name: string;
      status: "applied" | "failed" | "rolled_back";
      startedAt: string;
      finishedAt: string | null;
      appliedStepsCount: number;
    }>;

    error: string | null;
  };

  backup: {
    status: "not_configured";
    message: string;
  };

  errors: {
    database: string | null;
    migrations: string | null;
  };
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

export async function getDatabaseMonitoring(): Promise<DatabaseMonitoringResponse> {
  const response = await fetch("/api/admin/monitoring/database", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `Database monitoring request failed with status ${response.status}`,
    );
  }

  return result as DatabaseMonitoringResponse;
}
