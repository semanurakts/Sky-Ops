export type AdminSessionStatus =
  | "ACTIVE"
  | "EXPIRED"
  | "REVOKED"
  | "INACTIVE"
  | "ALL";

export type AdminUserRole =
  | "SYSTEM_ADMIN"
  | "OPERATIONS_ADMIN"
  | "STAFF"
  | "PASSENGER";

export interface AdminSession {
  id: string;
  userId: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: Exclude<AdminSessionStatus, "ALL">;
  isCurrent: boolean;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    role: AdminUserRole;
    isActive: boolean;
  };
}

export interface AdminSessionsResponse {
  sessions: AdminSession[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminSessionResponse {
  session: AdminSession;
}

export interface RevokeSessionResponse {
  revoked: boolean;
  session: AdminSession | null;
}

export interface RevokeUserSessionsResponse {
  userId: string;
  revokedCount: number;
  currentSessionPreserved: boolean;
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

async function sessionsApi<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api/admin${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  const result: unknown =
    response.status === 204
      ? null
      : await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `Request failed with status ${response.status}`,
    );
  }

  return result as T;
}

export function getAdminSessions(params: {
  status: AdminSessionStatus;
  page: number;
  pageSize: number;
  userId?: string;
}): Promise<AdminSessionsResponse> {
  const query = new URLSearchParams({
    status: params.status,
    page: String(params.page),
    pageSize: String(params.pageSize),
  });

  if (params.userId) {
    query.set("userId", params.userId);
  }

  return sessionsApi<AdminSessionsResponse>(
    `/sessions?${query.toString()}`,
  );
}

export function getAdminSession(
  sessionId: string,
): Promise<AdminSessionResponse> {
  return sessionsApi<AdminSessionResponse>(
    `/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export function revokeAdminSession(
  sessionId: string,
): Promise<RevokeSessionResponse> {
  return sessionsApi<RevokeSessionResponse>(
    `/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
  );
}

export function revokeAdminUserSessions(
  userId: string,
): Promise<RevokeUserSessionsResponse> {
  return sessionsApi<RevokeUserSessionsResponse>(
    `/users/${encodeURIComponent(userId)}/sessions`,
    { method: "DELETE" },
  );
}