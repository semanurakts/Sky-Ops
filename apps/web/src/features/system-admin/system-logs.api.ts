
export type SystemLogLevel = "INFO" | "WARN" | "ERROR";

export interface AdminSystemLog {
  id: string;
  level: SystemLogLevel;
  source: string;
  message: string;
  requestId: string | null;
  method: string | null;
  path: string | null;
  statusCode: number | null;
  durationMs: number | null;
  metadata: unknown;
  createdAt: string;
}

export interface AdminSystemLogsResponse {
  logs: AdminSystemLog[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface SystemLogFilters {
  level?: SystemLogLevel;
  source?: string;
  search?: string;
  statusCode?: number;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

async function systemLogsApi<T>(path: string): Promise<T> {
  const response = await fetch(`/api/admin/system-logs${path}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `System logs request failed with status ${response.status}`,
    );
  }

  return result as T;
}

export function getAdminSystemLogs(
  filters: SystemLogFilters,
): Promise<AdminSystemLogsResponse> {
  const query = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.level) {
    query.set("level", filters.level);
  }

  if (filters.source) {
    query.set("source", filters.source);
  }

  if (filters.search) {
    query.set("search", filters.search);
  }

  if (filters.statusCode !== undefined) {
    query.set("statusCode", String(filters.statusCode));
  }

  if (filters.from) {
    query.set("from", filters.from);
  }

  if (filters.to) {
    query.set("to", filters.to);
  }

  return systemLogsApi<AdminSystemLogsResponse>(
    `?${query.toString()}`,
  );
}
