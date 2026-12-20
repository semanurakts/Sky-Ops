
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/useAuth";
import "./UserManagementPage.css";

type UserRole =
  | "SYSTEM_ADMIN"
  | "OPERATIONS_ADMIN"
  | "STAFF"
  | "PASSENGER";

interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  isActive: boolean;
  personnelId: string | null;
  createdAt: string;
  updatedAt: string;
  personnel: {
    id: string;
    name: string;
    role: string;
  } | null;
}

interface PersonnelOption {
  id: string;
  name: string;
  role: string;
  status: string;
}

interface UsersResponse {
  users: AdminUser[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface PersonnelResponse {
  personnel: PersonnelOption[];
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

interface UserDetailsResponse {
  user: AdminUser;
}

const API_URL = "/api/admin/users";

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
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

interface UserManagementPageProps {
  language: "tr" | "en";
}

const PAGE_SIZE = 20;

type UserStatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

function UserManagementPage({ language }: UserManagementPageProps) {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [personnelOptions, setPersonnelOptions] = useState<PersonnelOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [personnelId, setPersonnelId] = useState("");

  const [roleDrafts, setRoleDrafts] = useState<Record<string, UserRole>>({});
  const [personnelDrafts, setPersonnelDrafts] = useState<Record<string, string>>({});
const [searchInput, setSearchInput] = useState("");
const [search, setSearch] = useState("");

const [roleFilter, setRoleFilter] =
  useState<UserRole | "ALL">("ALL");

const [statusFilter, setStatusFilter] =
  useState<UserStatusFilter>("ALL");

const [page, setPage] = useState(1);

const [pagination, setPagination] = useState({
  page: 1,
  pageSize: PAGE_SIZE,
  total: 0,
  totalPages: 0,
});

const [selectedUser, setSelectedUser] =
  useState<AdminUser | null>(null);

const [detailLoading, setDetailLoading] = useState(false);
const [detailError, setDetailError] = useState("");

  const tr = language === "tr";

  const text = {
    title: tr ? "Kullanıcı Yönetimi" : "User Management",
    description: tr
      ? "Sistem hesaplarını ve personel erişimlerini yönetin."
      : "Manage system accounts and personnel access.",
    createTitle: tr ? "Yeni Personel Hesabı" : "Create Staff Account",
    email: tr ? "E-posta adresi" : "Email address",
    password: tr ? "Geçici şifre" : "Temporary password",
    passwordHint: tr
      ? "En az 14 karakter."
      : "At least 14 characters.",
    personnel: tr ? "Personel kaydı" : "Personnel record",
    choosePersonnel: tr
      ? "Personel seçin"
      : "Select personnel",
    create: tr ? "Hesap Oluştur" : "Create Account",
    creating: tr ? "Oluşturuluyor..." : "Creating...",
    listTitle: tr ? "Kullanıcı Hesapları" : "User Accounts",
searchLabel: tr ? "Kullanıcı ara" : "Search users",
searchPlaceholder: tr
  ? "E-posta veya kullanıcı adı..."
  : "Email or display name...",
searchButton: tr ? "Ara" : "Search",
roleFilter: tr ? "Role göre filtrele" : "Filter by role",
statusFilter: tr ? "Hesap durumuna göre filtrele" : "Filter by status",
allRoles: tr ? "Tüm roller" : "All roles",
allStatuses: tr ? "Tüm hesaplar" : "All accounts",
activeAccounts: tr ? "Aktif hesaplar" : "Active accounts",
inactiveAccounts: tr ? "Pasif hesaplar" : "Inactive accounts",
details: tr ? "Detaylar" : "Details",
detailTitle: tr ? "Kullanıcı detayları" : "User details",
createdAt: tr ? "Oluşturulma tarihi" : "Created at",
updatedAt: tr ? "Son güncelleme" : "Last updated",
close: tr ? "Kapat" : "Close",
previousPage: tr ? "Önceki" : "Previous",
nextPage: tr ? "Sonraki" : "Next",
page: tr ? "Sayfa" : "Page",
    refresh: tr ? "Yenile" : "Refresh",
    account: tr ? "Hesap" : "Account",
    role: tr ? "Rol" : "Role",
    linkedPersonnel: tr ? "Bağlı Personel" : "Linked Personnel",
    status: tr ? "Durum" : "Status",
    actions: tr ? "İşlemler" : "Actions",
    active: tr ? "Aktif" : "Active",
    inactive: tr ? "Pasif" : "Inactive",
    activate: tr ? "Etkinleştir" : "Activate",
    deactivate: tr ? "Devre dışı bırak" : "Deactivate",
    save: tr ? "Kaydet" : "Save",
    loading: tr ? "Kullanıcılar yükleniyor..." : "Loading users...",
    empty: tr ? "Henüz kullanıcı bulunamadı." : "No users found.",
    noPersonnel: tr
      ? "Bağlanabilecek personel kaydı bulunamadı."
      : "No unlinked personnel records available.",
    selectPersonnel: tr
      ? "Bu rol için personel seçmelisiniz."
      : "Select a personnel record for this role.",
    self: tr ? "Siz" : "You",
    roles: {
  SYSTEM_ADMIN: "SYSTEM_ADMIN",
  OPERATIONS_ADMIN: tr
    ? "Operasyon Yöneticisi"
    : "Operations Admin",
  STAFF: "STAFF",
  PASSENGER: tr ? "Yolcu" : "Passenger",
},
  };

  const fetchUsers = useCallback(async (): Promise<UsersResponse> => {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
    role: roleFilter,
    status: statusFilter,
  });

  if (search) {
    query.set("search", search);
  }

  return apiRequest<UsersResponse>(`?${query.toString()}`);
}, [page, roleFilter, search, statusFilter]);

const loadData = useCallback(async () => {
  setLoading(true);
  setLoadError("");

  try {
    const [userResult, personnelResult] = await Promise.all([
      fetchUsers(),
      apiRequest<PersonnelResponse>("/personnel-options"),
    ]);

    setUsers(userResult.users);
    setPagination(userResult.pagination);
    setPersonnelOptions(personnelResult.personnel);
  } catch (error) {
    setLoadError(
      error instanceof Error
        ? error.message
        : "Could not load user accounts.",
    );
  } finally {
    setLoading(false);
  }
}, [fetchUsers]);

useEffect(() => {
  let isActive = true;

  fetchUsers()
    .then((result) => {
      if (!isActive) return;

      setUsers(result.users);
      setPagination(result.pagination);
      setLoadError("");
    })
    .catch((error: unknown) => {
      if (!isActive) return;

      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not load user accounts.",
      );
    })
    .finally(() => {
      if (isActive) {
        setLoading(false);
      }
    });

  return () => {
    isActive = false;
  };
}, [fetchUsers]);

useEffect(() => {
  let isActive = true;

  apiRequest<PersonnelResponse>("/personnel-options")
    .then((result) => {
      if (isActive) {
        setPersonnelOptions(result.personnel);
      }
    })
    .catch((error: unknown) => {
      if (!isActive) return;

      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not load personnel options.",
      );
    });

  return () => {
    isActive = false;
  };
}, []);

function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();

  setLoading(true);
  setPage(1);
  setSearch(searchInput.trim());
}

function handleRoleFilterChange(value: UserRole | "ALL") {
  setLoading(true);
  setPage(1);
  setRoleFilter(value);
}

function handleStatusFilterChange(value: UserStatusFilter) {
  setLoading(true);
  setPage(1);
  setStatusFilter(value);
}

function handlePageChange(nextPage: number) {
  if (
    nextPage < 1 ||
    nextPage > pagination.totalPages ||
    nextPage === page
  ) {
    return;
  }

  setLoading(true);
  setPage(nextPage);
}

async function handleViewDetails(userId: string) {
  setSelectedUser(null);
  setDetailError("");
  setDetailLoading(true);

  try {
    const result = await apiRequest<UserDetailsResponse>(
      `/${encodeURIComponent(userId)}`,
    );

    setSelectedUser(result.user);
  } catch (error) {
    setDetailError(
      error instanceof Error
        ? error.message
        : "Could not load user details.",
    );
  } finally {
    setDetailLoading(false);
  }
}

  async function handleCreateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setNotice(null);

    if (!personnelId) {
      setNotice({
        type: "error",
        message: text.selectPersonnel,
      });
      return;
    }

    setSaving(true);

    try {
      await apiRequest("", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password,
          personnelId,
        }),
      });

      setEmail("");
      setPassword("");
      setPersonnelId("");

      setNotice({
        type: "success",
        message: tr
          ? "Personel hesabı başarıyla oluşturuldu."
          : "Staff account created successfully.",
      });

      await loadData();
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Account creation failed.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleUpdate(account: AdminUser) {
    const nextRole = roleDrafts[account.id] ?? account.role;

    const nextPersonnelId =
      personnelDrafts[account.id] ?? account.personnelId ?? "";

    if (nextRole === "STAFF" && !nextPersonnelId) {
      setNotice({
        type: "error",
        message: text.selectPersonnel,
      });
      return;
    }

    if (
      nextRole === account.role &&
      (nextRole !== "STAFF" ||
        nextPersonnelId === account.personnelId)
    ) {
      return;
    }

    setBusyUserId(account.id);
    setNotice(null);

    try {
      await apiRequest(`/${encodeURIComponent(account.id)}/role`, {
        method: "PATCH",
        body: JSON.stringify({
          role: nextRole,
          ...(nextRole === "STAFF"
            ? { personnelId: nextPersonnelId }
            : {}),
        }),
      });

      setNotice({
        type: "success",
        message: tr
          ? "Kullanıcı rolü güncellendi."
          : "User role updated.",
      });

      setRoleDrafts((current) => {
        const updated = { ...current };
        delete updated[account.id];
        return updated;
      });

      setPersonnelDrafts((current) => {
        const updated = { ...current };
        delete updated[account.id];
        return updated;
      });

      await loadData();
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Role update failed.",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleStatusToggle(account: AdminUser) {
    const nextStatus = !account.isActive;

    const confirmation = tr
      ? `Bu hesabı ${nextStatus ? "aktif" : "pasif"} yapmak istiyor musunuz?`
      : `Do you want to ${nextStatus ? "activate" : "deactivate"} this account?`;

    if (!window.confirm(confirmation)) {
      return;
    }

    setBusyUserId(account.id);
    setNotice(null);

    try {
      await apiRequest(`/${encodeURIComponent(account.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          isActive: nextStatus,
        }),
      });

      setNotice({
        type: "success",
        message: tr
          ? "Hesap durumu güncellendi."
          : "Account status updated.",
      });

      await loadData();
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Status update failed.",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  function formatDate(value: string): string {
    return new Intl.DateTimeFormat(
      tr ? "tr-TR" : "en-US",
      { dateStyle: "medium" },
    ).format(new Date(value));
  }

  return (
    <section className="user-management">
      <header className="user-management-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="user-management-refresh"
          onClick={() => void loadData()}
          disabled={loading}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </header>

      {notice && (
        <div
          className={`user-management-notice ${notice.type}`}
          role="status"
        >
          <i
            className={`fa-solid ${
              notice.type === "success"
                ? "fa-circle-check"
                : "fa-circle-exclamation"
            }`}
          />
          <span>{notice.message}</span>
        </div>
      )}

      {loadError && (
        <div className="user-management-notice error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{loadError}</span>
        </div>
      )}

      <section className="user-management-card">
        <div className="user-management-card-heading">
          <div className="user-management-card-icon">
            <i className="fa-solid fa-user-plus" />
          </div>

          <div>
            <h2>{text.createTitle}</h2>
            <p>
              {tr
                ? "Mevcut bir personel kaydına yeni bir STAFF hesabı bağlayın."
                : "Create a STAFF account linked to an existing personnel record."}
            </p>
          </div>
        </div>

        <form
          className="user-management-form"
          onSubmit={handleCreateAccount}
        >
          <div className="user-management-field">
            <label htmlFor="new-user-email">{text.email}</label>
            <input
              id="new-user-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={254}
              autoComplete="email"
              required
            />
          </div>

          <div className="user-management-field">
            <label htmlFor="new-user-password">{text.password}</label>
            <input
              id="new-user-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={14}
              maxLength={1024}
              autoComplete="new-password"
              required
            />
            <small>{text.passwordHint}</small>
          </div>

          <div className="user-management-field">
            <label htmlFor="new-user-personnel">{text.personnel}</label>
            <select
              id="new-user-personnel"
              value={personnelId}
              onChange={(event) => setPersonnelId(event.target.value)}
              required
            >
              <option value="">{text.choosePersonnel}</option>

              {personnelOptions.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name} — {person.role} ({person.id})
                </option>
              ))}
            </select>

            {personnelOptions.length === 0 && (
              <small>{text.noPersonnel}</small>
            )}
          </div>

          <div className="user-management-form-action">
            <button
              type="submit"
              className="user-management-primary-button"
              disabled={saving || personnelOptions.length === 0}
            >
              <i className="fa-solid fa-user-plus" />
              {saving ? text.creating : text.create}
            </button>
          </div>
        </form>
      </section>

      <section className="user-management-card">
<div className="user-management-list-heading">
  <div>
    <h2>{text.listTitle}</h2>
    <p>
      {pagination.total} {tr ? "hesap" : "accounts"}
    </p>
  </div>
</div>

<div className="user-management-filters">
  <form
    className="user-management-search"
    onSubmit={handleSearchSubmit}
  >
    <input
      type="search"
      value={searchInput}
      onChange={(event) => setSearchInput(event.target.value)}
      placeholder={text.searchPlaceholder}
      maxLength={120}
      aria-label={text.searchLabel}
    />
    <button type="submit" disabled={loading}>
      <i className="fa-solid fa-magnifying-glass" />
      {text.searchButton}
    </button>
  </form>

  <div className="user-management-filter">
    <label htmlFor="user-role-filter">{text.roleFilter}</label>
    <select
      id="user-role-filter"
      value={roleFilter}
      disabled={loading}
      onChange={(event) =>
        handleRoleFilterChange(
          event.target.value as UserRole | "ALL",
        )
      }
    >
      <option value="ALL">{text.allRoles}</option>
      <option value="SYSTEM_ADMIN">SYSTEM_ADMIN</option>
      <option value="OPERATIONS_ADMIN">OPERATIONS_ADMIN</option>
      <option value="STAFF">STAFF</option>
      <option value="PASSENGER">PASSENGER</option>
    </select>
  </div>

  <div className="user-management-filter">
    <label htmlFor="user-status-filter">{text.statusFilter}</label>
    <select
      id="user-status-filter"
      value={statusFilter}
      disabled={loading}
      onChange={(event) =>
        handleStatusFilterChange(
          event.target.value as UserStatusFilter,
        )
      }
    >
      <option value="ALL">{text.allStatuses}</option>
      <option value="ACTIVE">{text.activeAccounts}</option>
      <option value="INACTIVE">{text.inactiveAccounts}</option>
    </select>
  </div>
</div>

        {loading ? (
          <p className="user-management-empty">{text.loading}</p>
        ) : users.length === 0 ? (
          <p className="user-management-empty">{text.empty}</p>
        ) : (
          <div className="user-management-table-wrapper">
            <table className="user-management-table">
              <thead>
                <tr>
                  <th>{text.account}</th>
                  <th>{text.role}</th>
                  <th>{text.linkedPersonnel}</th>
                  <th>{text.status}</th>
                  <th>{text.actions}</th>
                </tr>
              </thead>

              <tbody>
                {users.map((account) => {
                  const selectedRole =
                    roleDrafts[account.id] ?? account.role;

                  const selectedPersonnel =
                    personnelDrafts[account.id] ??
                    account.personnelId ??
                    "";

const isSelf = currentUser?.id === account.id;
const isBusy = busyUserId === account.id;
const isProtectedSystemAdmin = account.role === "SYSTEM_ADMIN";

                  return (
                    <tr key={account.id}>
                      <td>
                        <div className="user-management-account">
                          <strong>
                            {account.email}

                            {isSelf && (
                              <span className="user-management-self">
                                {text.self}
                              </span>
                            )}
                          </strong>

                          <small>{formatDate(account.createdAt)}</small>
                        </div>
                      </td>

                      <td>
                        <select
                          className="user-management-role-select"
                          value={selectedRole}
disabled={isBusy || isSelf || isProtectedSystemAdmin}                          onChange={(event) =>
                            setRoleDrafts((current) => ({
                              ...current,
                              [account.id]: event.target.value as UserRole,
                            }))
                          }
                          aria-label={`${text.role}: ${account.email}`}
                        >
                          <option value="SYSTEM_ADMIN" disabled>
  {text.roles.SYSTEM_ADMIN}
</option>

<option value="OPERATIONS_ADMIN">
  {text.roles.OPERATIONS_ADMIN}
</option>

<option value="STAFF">
  {text.roles.STAFF}
</option>

<option value="PASSENGER">
  {text.roles.PASSENGER}
</option>
                        </select>

                        {selectedRole === "STAFF" &&
                          !account.personnelId && (
                            <select
                              className="user-management-personnel-select"
                              value={selectedPersonnel}
                              disabled={isBusy}
                              onChange={(event) =>
                                setPersonnelDrafts((current) => ({
                                  ...current,
                                  [account.id]: event.target.value,
                                }))
                              }
                              aria-label={`${text.personnel}: ${account.email}`}
                            >
                              <option value="">
                                {text.choosePersonnel}
                              </option>

                              {personnelOptions.map((person) => (
                                <option key={person.id} value={person.id}>
                                  {person.name} — {person.role}
                                </option>
                              ))}
                            </select>
                          )}
                      </td>

                      <td>
                        {account.personnel ? (
                          <div className="user-management-person">
                            <strong>{account.personnel.name}</strong>
                            <small>{account.personnel.role}</small>
                          </div>
                        ) : (
                          <span className="user-management-muted">—</span>
                        )}
                      </td>

                      <td>
                        <span
                          className={`user-management-status ${
                            account.isActive ? "active" : "inactive"
                          }`}
                        >
                          {account.isActive ? text.active : text.inactive}
                        </span>
                      </td>

                      <td>
  <div className="user-management-actions">
    <button
      type="button"
      className="user-management-details-button"
      disabled={detailLoading}
      aria-label={`${text.details}: ${account.email}`}
      onClick={() => void handleViewDetails(account.id)}
    >
      <i className="fa-solid fa-eye" />
      {text.details}
    </button>

    <button
      type="button"
      className="user-management-save-button"
      disabled={
        isBusy ||
        isSelf ||
        isProtectedSystemAdmin ||
        (selectedRole === account.role &&
          (selectedRole !== "STAFF" ||
            selectedPersonnel === account.personnelId))
      }
      onClick={() => void handleRoleUpdate(account)}
    >
      {text.save}
    </button>

    <button
      type="button"
      className={`user-management-status-button ${
        account.isActive ? "deactivate" : "activate"
      }`}
      disabled={
        isBusy ||
        isProtectedSystemAdmin ||
        (isSelf && account.isActive)
      }
      onClick={() => void handleStatusToggle(account)}
    >
      {account.isActive ? text.deactivate : text.activate}
    </button>
  </div>
</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
{pagination.totalPages > 0 && (
  <div className="user-management-pagination">
    <span>
      {text.page} {pagination.page} / {pagination.totalPages}
      {" · "}
      {pagination.total} {tr ? "kayıt" : "records"}
    </span>

    <div>
      <button
        type="button"
        disabled={loading || page <= 1}
        onClick={() => handlePageChange(page - 1)}
      >
        {text.previousPage}
      </button>

      <button
        type="button"
        disabled={
          loading ||
          page >= pagination.totalPages
        }
        onClick={() => handlePageChange(page + 1)}
      >
        {text.nextPage}
      </button>
    </div>
  </div>
)}
      </section>
{(detailLoading || detailError || selectedUser) && (
  <div className="user-management-modal-backdrop">
    <section
      className="user-management-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-detail-title"
    >
      <header className="user-management-modal-heading">
        <h2 id="user-detail-title">{text.detailTitle}</h2>

        <button
          type="button"
          onClick={() => {
            setSelectedUser(null);
            setDetailError("");
          }}
        >
          {text.close}
        </button>
      </header>

      {detailLoading ? (
        <p className="user-management-empty">{text.loading}</p>
      ) : detailError ? (
        <div className="user-management-notice error" role="alert">
          {detailError}
        </div>
      ) : selectedUser ? (
        <dl className="user-management-detail-list">
          <div>
            <dt>{text.account}</dt>
            <dd>{selectedUser.displayName || selectedUser.email}</dd>
          </div>

          <div>
            <dt>{text.email}</dt>
            <dd>{selectedUser.email}</dd>
          </div>

          <div>
            <dt>{text.role}</dt>
            <dd>{text.roles[selectedUser.role]}</dd>
          </div>

          <div>
            <dt>{text.status}</dt>
            <dd>
              {selectedUser.isActive ? text.active : text.inactive}
            </dd>
          </div>

          <div>
            <dt>{text.linkedPersonnel}</dt>
            <dd>
              {selectedUser.personnel
                ? `${selectedUser.personnel.name} (${selectedUser.personnel.role})`
                : "—"}
            </dd>
          </div>

          <div>
            <dt>{text.createdAt}</dt>
            <dd>{formatDate(selectedUser.createdAt)}</dd>
          </div>

          <div>
            <dt>{text.updatedAt}</dt>
            <dd>{formatDate(selectedUser.updatedAt)}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  </div>
)}
    </section>
  );
}

export default UserManagementPage;
