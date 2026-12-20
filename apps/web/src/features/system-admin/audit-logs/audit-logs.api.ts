export type AuditAction =
  | "USER_CREATED"
  | "USER_ROLE_CHANGED"
  | "USER_ACTIVATED"
  | "USER_DEACTIVATED"
  | "SESSION_REVOKED"
  | "USER_SESSIONS_REVOKED";

export type AuditTargetType = "USER" | "SESSION";

export interface AdminAuditLog {
  id: string;
  actorUserId: string;
  actorEmail: string;
  actorSessionId: string | null;
  targetUserId: string;
  targetUserEmail: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  metadata: unknown;
  createdAt: string;
}

export interface AdminAuditLogsResponse {
  logs: AdminAuditLog[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

async function auditLogsApi<T>(path: string): Promise<T> {
  const response = await fetch(`/api/admin${path}`, {
    credentials: "include",
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `Request failed with status ${response.status}`,
    );
  }

  return result as T;
}

export interface AuditLogFilters {
  action?: AuditAction;
  actorUserId?: string;
  targetUserId?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export function getAdminAuditLogs(
  filters: AuditLogFilters,
): Promise<AdminAuditLogsResponse> {
  const query = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.action) {
    query.set("action", filters.action);
  }

  if (filters.actorUserId) {
    query.set("actorUserId", filters.actorUserId);
  }

  if (filters.targetUserId) {
    query.set("targetUserId", filters.targetUserId);
  }

  if (filters.from) {
    query.set("from", filters.from);
  }

  if (filters.to) {
    query.set("to", filters.to);
  }

  return auditLogsApi<AdminAuditLogsResponse>(
    `/audit-logs?${query.toString()}`,
  );
}