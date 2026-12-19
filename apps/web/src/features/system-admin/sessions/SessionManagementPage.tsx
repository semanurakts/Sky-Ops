import { useCallback, useEffect, useState } from "react";
import {
  getAdminSessions,
  revokeAdminSession,
  revokeAdminUserSessions,
  type AdminSession,
  type AdminSessionStatus,
} from "./sessions.api";
import "./SessionManagementPage.css";

interface SessionManagementPageProps {
  language: "tr" | "en";
}

interface Notice {
  type: "success" | "error";
  message: string;
}

const PAGE_SIZE = 20;

function SessionManagementPage({
  language,
}: SessionManagementPageProps) {
  const tr = language === "tr";

  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [status, setStatus] = useState<AdminSessionStatus>("ACTIVE");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const text = {
    title: tr ? "Oturum Yönetimi" : "Session Management",
    description: tr
      ? "Kullanıcı oturumlarını görüntüleyin ve güvenli erişimi yönetin."
      : "View user sessions and manage secure access.",
    refresh: tr ? "Yenile" : "Refresh",
    filters: tr ? "Oturum Durumu" : "Session Status",
    active: tr ? "Aktif" : "Active",
    expired: tr ? "Süresi Dolmuş" : "Expired",
    revoked: tr ? "Sonlandırılmış" : "Revoked",
    inactive: tr ? "Pasif Kullanıcı" : "Inactive User",
    all: tr ? "Tüm Oturumlar" : "All Sessions",
    listTitle: tr ? "Kullanıcı Oturumları" : "User Sessions",
    account: tr ? "Kullanıcı" : "User",
    role: tr ? "Rol" : "Role",
    started: tr ? "Başlangıç" : "Started",
    lastSeen: tr ? "Son Görülme" : "Last Seen",
    expires: tr ? "Bitiş" : "Expires",
    status: tr ? "Durum" : "Status",
    actions: tr ? "İşlemler" : "Actions",
    current: tr ? "Mevcut oturum" : "Current session",
    activeAccount: tr ? "Hesap aktif" : "Account active",
    inactiveAccount: tr ? "Hesap pasif" : "Account inactive",
    revoke: tr ? "Sonlandır" : "Revoke",
    revokeOthers: tr
  ? "Tüm aktif oturumları sonlandır"
  : "Revoke all active sessions",
    loading: tr ? "Oturumlar yükleniyor..." : "Loading sessions...",
    empty: tr
      ? "Bu filtre için oturum bulunamadı."
      : "No sessions found for this filter.",
    previous: tr ? "Önceki" : "Previous",
    next: tr ? "Sonraki" : "Next",
    page: tr ? "Sayfa" : "Page",
    of: tr ? "/" : "of",
    total: tr ? "oturum" : "sessions",
    revokeConfirm: tr
      ? "Bu oturumu sonlandırmak istediğinize emin misiniz?"
      : "Are you sure you want to revoke this session?",
    bulkConfirm: tr
      ? "Bu kullanıcının mevcut yönetici oturumu hariç tüm aktif oturumları sonlandırılacak. Devam etmek istiyor musunuz?"
      : "All active sessions for this user will be revoked, except the current administrator session. Continue?",
    revokeSuccess: tr
      ? "Oturum başarıyla sonlandırıldı."
      : "Session revoked successfully.",
    noSessionsRevoked: tr
      ? "Sonlandırılacak aktif oturum bulunamadı."
      : "No active sessions needed to be revoked.",
    roleLabels: {
      SYSTEM_ADMIN: "SYSTEM_ADMIN",
      OPERATIONS_ADMIN: tr ? "Operasyon Yöneticisi" : "Operations Admin",
      STAFF: "STAFF",
      PASSENGER: tr ? "Yolcu" : "Passenger",
    },
  };

  const fetchData = useCallback(() => {
    return getAdminSessions({
      status,
      page,
      pageSize: PAGE_SIZE,
    });
  }, [status, page]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");

    try {
      const result = await fetchData();

      setSessions(result.sessions);
      setPagination(result.pagination);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not load sessions.",
      );
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    let isActive = true;

    fetchData()
      .then((result) => {
        if (!isActive) return;

        setSessions(result.sessions);
        setPagination(result.pagination);
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (!isActive) return;

        setLoadError(
          error instanceof Error
            ? error.message
            : "Could not load sessions.",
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
  }, [fetchData]);

  function formatDate(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "—";
    }

    return new Intl.DateTimeFormat(
      tr ? "tr-TR" : "en-US",
      {
        dateStyle: "medium",
        timeStyle: "short",
      },
    ).format(date);
  }

  function getStatusLabel(session: AdminSession): string {
    switch (session.status) {
      case "ACTIVE":
        return text.active;
      case "EXPIRED":
        return text.expired;
      case "REVOKED":
        return text.revoked;
      case "INACTIVE":
        return text.inactive;
      default:
        return session.status;
    }
  }

  async function handleRevokeSession(session: AdminSession) {
    if (session.isCurrent || session.status !== "ACTIVE") {
      return;
    }

    if (!window.confirm(text.revokeConfirm)) {
      return;
    }

    setBusyAction(`session:${session.id}`);
    setNotice(null);

    try {
      await revokeAdminSession(session.id);

      setNotice({
        type: "success",
        message: text.revokeSuccess,
      });

      await loadData();
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Session revocation failed.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRevokeUserSessions(session: AdminSession) {
    if (!window.confirm(text.bulkConfirm)) {
      return;
    }

    setBusyAction(`user:${session.userId}`);
    setNotice(null);

    try {
      const result = await revokeAdminUserSessions(session.userId);

       setNotice({
        type: "success",
        message:
          result.revokedCount > 0
            ? tr
              ? `${result.revokedCount} aktif oturum başarıyla sonlandırıldı.`
              : `${result.revokedCount} active ${
                  result.revokedCount === 1 ? "session" : "sessions"
                } revoked successfully.`
            : text.noSessionsRevoked,
      });

      await loadData();
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Bulk session revocation failed.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  function handleStatusChange(nextStatus: AdminSessionStatus) {
    setLoading(true);
    setPage(1);
    setStatus(nextStatus);
    setNotice(null);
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

  return (
    <section className="session-management">
      <header className="session-management-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="session-management-refresh"
          onClick={() => void loadData()}
          disabled={loading}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </header>

      {notice && (
        <div
          className={`session-management-notice ${notice.type}`}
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
        <div className="session-management-notice error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{loadError}</span>
        </div>
      )}

      <section className="session-management-card">
        <div className="session-management-toolbar">
          <div>
            <h2>{text.listTitle}</h2>
            <p>
              {pagination.total} {text.total}
            </p>
          </div>

          <div className="session-management-filter">
            <label htmlFor="session-status-filter">
              {text.filters}
            </label>

            <select
              id="session-status-filter"
              value={status}
              onChange={(event) =>
                handleStatusChange(
                  event.target.value as AdminSessionStatus,
                )
              }
            >
              <option value="ACTIVE">{text.active}</option>
              <option value="EXPIRED">{text.expired}</option>
              <option value="REVOKED">{text.revoked}</option>
              <option value="INACTIVE">{text.inactive}</option>
              <option value="ALL">{text.all}</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="session-management-empty">{text.loading}</p>
        ) : sessions.length === 0 ? (
          <p className="session-management-empty">{text.empty}</p>
        ) : (
          <div className="session-management-table-wrapper">
            <table className="session-management-table">
              <thead>
                <tr>
                  <th>{text.account}</th>
                  <th>{text.role}</th>
                  <th>{text.started}</th>
                  <th>{text.lastSeen}</th>
                  <th>{text.expires}</th>
                  <th>{text.status}</th>
                  <th>{text.actions}</th>
                </tr>
              </thead>

              <tbody>
                {sessions.map((session, index) => {
                  const isFirstSessionForUser =
                    sessions.findIndex(
                      (item) => item.userId === session.userId,
                    ) === index;

                  const isSessionBusy =
                    busyAction === `session:${session.id}`;

                  const isUserBusy =
                    busyAction === `user:${session.userId}`;

                  return (
                    <tr key={session.id}>
                      <td>
                        <div className="session-management-account">
                          <strong>
                            {session.user.displayName ||
                              session.user.email}
                          </strong>
                          <small>{session.user.email}</small>

                          {session.isCurrent && (
                            <span className="session-management-current">
                              {text.current}
                            </span>
                          )}

                          <span
                            className={`session-management-account-status ${
                              session.user.isActive ? "active" : "inactive"
                            }`}
                          >
                            {session.user.isActive
                              ? text.activeAccount
                              : text.inactiveAccount}
                          </span>
                        </div>
                      </td>

                      <td>
                        <span className="session-management-role">
                          {text.roleLabels[session.user.role]}
                        </span>
                      </td>

                      <td>{formatDate(session.createdAt)}</td>
                      <td>{formatDate(session.lastSeenAt)}</td>
                      <td>{formatDate(session.expiresAt)}</td>

                      <td>
                        <span
                          className={`session-management-status ${session.status.toLowerCase()}`}
                        >
                          {getStatusLabel(session)}
                        </span>
                      </td>

                      <td>
                        <div className="session-management-actions">
                          <button
                            type="button"
                            className="session-management-revoke-button"
                            disabled={
                              busyAction !== null ||
                              session.isCurrent ||
                              session.status !== "ACTIVE"
                            }
                            onClick={() =>
                              void handleRevokeSession(session)
                            }
                          >
                            {isSessionBusy
                              ? "..."
                              : text.revoke}
                          </button>

                          {isFirstSessionForUser && (
                            <button
                              type="button"
                              className="session-management-bulk-button"
                              disabled={
                                busyAction !== null ||
                                !session.user.isActive
                              }
                              onClick={() =>
                                void handleRevokeUserSessions(session)
                              }
                            >
                              {isUserBusy
                                ? "..."
                                : text.revokeOthers}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="session-management-pagination">
          <span>
            {text.page} {pagination.page} {text.of}{" "}
            {Math.max(pagination.totalPages, 1)}
          </span>

          <div>
            <button
              type="button"
              onClick={() => handlePageChange(page - 1)}
              disabled={loading || page <= 1}
            >
              {text.previous}
            </button>

            <button
              type="button"
              onClick={() => handlePageChange(page + 1)}
              disabled={
                loading ||
                pagination.totalPages === 0 ||
                page >= pagination.totalPages
              }
            >
              {text.next}
            </button>
          </div>
        </div>
      </section>
    </section>
  );
}

export default SessionManagementPage;