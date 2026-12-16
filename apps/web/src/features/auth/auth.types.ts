export type AuthRole =
  | "SYSTEM_ADMIN"
  | "OPERATIONS_ADMIN"
  | "STAFF"
  | "PASSENGER";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  role: AuthRole;
  personnelId: string | null;
  isActive?: boolean;
}

export interface AuthSessionResponse {
  user: AuthUser;
  expiresAt: string;
}