export type SystemConfigurationKey =
  | "session.timeout_minutes"
  | "booking.hold_duration_minutes"
  | "booking.max_passengers";

export type SystemConfigurationCategory = "security" | "booking";

export interface AdminSystemConfiguration {
  key: SystemConfigurationKey;
  category: SystemConfigurationCategory;
  valueType: "INTEGER";
  value: number;
  description: string;
  min: number;
  max: number;
  updatedAt: string;
}

export interface AdminSystemConfigurationsResponse {
  configurations: AdminSystemConfiguration[];
}

export interface AdminSystemConfigurationHistoryEntry {
  id: string;
  configurationKey: SystemConfigurationKey;
  oldValue: number | null;
  newValue: number;
  actorUserId: string;
  actorEmail: string;
  actorSessionId: string | null;
  createdAt: string;
}

export interface AdminSystemConfigurationHistoryResponse {
  history: AdminSystemConfigurationHistoryEntry[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface SystemConfigurationHistoryFilters {
  page: number;
  pageSize: number;
  key?: SystemConfigurationKey;
}

export interface AdminSystemConfigurationUpdateResponse {
  configuration: {
    changed: boolean;
    key: SystemConfigurationKey;
    oldValue: number;
    value: number;
    updatedAt: string;
  };
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

async function systemConfigurationApi<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(
    `/api/admin/system-configuration${path}`,
    {
      ...options,
      headers,
      credentials: "include",
      cache: "no-store",
    },
  );

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `System configuration request failed with status ${response.status}`,
    );
  }

  return result as T;
}

export function getAdminSystemConfigurations(): Promise<AdminSystemConfigurationsResponse> {
  return systemConfigurationApi<AdminSystemConfigurationsResponse>("");
}

export function getAdminSystemConfigurationHistory(
  filters: SystemConfigurationHistoryFilters,
): Promise<AdminSystemConfigurationHistoryResponse> {
  const query = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.key) {
    query.set("key", filters.key);
  }

  return systemConfigurationApi<AdminSystemConfigurationHistoryResponse>(
    `/history?${query.toString()}`,
  );
}

export function updateAdminSystemConfiguration(
  key: SystemConfigurationKey,
  value: number,
): Promise<AdminSystemConfigurationUpdateResponse> {
  return systemConfigurationApi<AdminSystemConfigurationUpdateResponse>(
    `/${encodeURIComponent(key)}`,
    {
      method: "PUT",
      body: JSON.stringify({ value }),
    },
  );
}