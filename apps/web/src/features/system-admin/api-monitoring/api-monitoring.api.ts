export interface ApiMonitoringResponse {
  status: "healthy" | "degraded";
  checkedAt: string;
  api: {
    status: string;
    service: string;
    startedAt: string;
    uptimeSeconds: number;
    totalRequests: number;
    totalServerErrors: number;
    averageResponseTimeMs: number;
    lastResponseTimeMs: number | null;
    lastRequestAt: string | null;
  };
  database: {
    status: "connected" | "disconnected";
    responseTimeMs: number | null;
  };
  recentErrors: Array<{
    code: string;
    statusCode: number;
    timestamp: string;
  }>;
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

export async function getApiMonitoring(): Promise<ApiMonitoringResponse> {
  const response = await fetch("/api/admin/monitoring/api", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `Monitoring request failed with status ${response.status}`,
    );
  }

  return result as ApiMonitoringResponse;
}