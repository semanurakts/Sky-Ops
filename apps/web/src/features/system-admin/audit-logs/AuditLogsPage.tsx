import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  getAdminAuditLogs,
  type AdminAuditLog,
  type AuditAction,
} from "./audit-logs.api";
import "./AuditLogsPage.css";

interface AuditLogsPageProps {
  language: "tr" | "en";
}

interface AuditLogFilters {
  action: AuditAction | "";
  actorUserId: string;
  targetUserId: string;
  from: string;
  to: string;
}

const PAGE_SIZE = 20;

const EMPTY_FILTERS: AuditLogFilters = {
  action: "",
  actorUserId: "",
  targetUserId: "",
  from: "",
  to: "",
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACTIONS: AuditAction[] = [
  "USER_CREATED",
  "USER_ROLE_CHANGED",
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "SESSION_REVOKED",
  "USER_SESSIONS_REVOKED",
];

function AuditLogsPage({ language }: AuditLogsPageProps) {
  const tr = language === "tr";

  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [filters, setFilters] =
    useState<AuditLogFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<AuditLogFilters>(EMPTY_FILTERS);

  const [selectedLog, setSelectedLog] =
    useState<AdminAuditLog | null>(null);

  const [page, setPage] = useState(1);
  const [reloadVersion, setReloadVersion] = useState(0);

  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");

  const text = {
    title: tr ? "Denetim Kayıtları" : "Audit Logs",
    description: tr
      ? "Sistem yöneticisi ve kullanıcı işlemlerini görüntüleyin."
      : "Review system administrator and user activity records.",
    refresh: tr ? "Yenile" : "Refresh",
    filters: tr ? "Kayıt Filtreleri" : "Audit Log Filters",
    action: tr ? "İşlem Türü" : "Action Type",
    allActions: tr ? "Tüm İşlemler" : "All Actions",
    actor: tr ? "İşlemi Yapan Kullanıcı ID" : "Actor User ID",
    target: tr ? "Etkilenen Kullanıcı ID" : "Target User ID",
    actorPlaceholder: tr ? "Yönetici UUID" : "Administrator UUID",
    targetPlaceholder: tr ? "Kullanıcı UUID" : "User UUID",
    from: tr ? "Başlangıç Tarihi" : "From Date",
    to: tr ? "Bitiş Tarihi" : "To Date",
    apply: tr ? "Filtrele" : "Apply Filters",
    reset: tr ? "Temizle" : "Clear",
    listTitle: tr ? "Denetim Kayıtları" : "Audit Records",
    date: tr ? "Tarih" : "Date",
    actionColumn: tr ? "İşlem" : "Action",
    actorColumn: tr ? "İşlemi Yapan" : "Actor",
    targetColumn: tr ? "Etkilenen Kullanıcı" : "Target User",
    targetType: tr ? "Hedef Türü" : "Target Type",
    details: tr ? "Detaylar" : "Details",
    viewDetails: tr ? "Görüntüle" : "View Details",
    loading: tr
      ? "Denetim kayıtları yükleniyor..."
      : "Loading audit logs...",
    empty: tr
      ? "Bu filtreler için denetim kaydı bulunamadı."
      : "No audit records found for these filters.",
    previous: tr ? "Önceki" : "Previous",
    next: tr ? "Sonraki" : "Next",
    page: tr ? "Sayfa" : "Page",
    of: tr ? "/" : "of",
    total: tr ? "kayıt" : "records",
    modalTitle: tr ? "Denetim Kaydı Detayları" : "Audit Log Details",
    close: tr ? "Kapat" : "Close",
    actorId: tr ? "İşlemi Yapan Kullanıcı ID" : "Actor User ID",
    actorEmail: tr ? "İşlemi Yapan E-posta" : "Actor Email",
    actorSession: tr ? "İşlem Oturumu ID" : "Actor Session ID",
    targetId: tr ? "Etkilenen Kullanıcı ID" : "Target User ID",
    targetEmail: tr ? "Etkilenen Kullanıcı E-posta" : "Target User Email",
    targetRecord: tr ? "Hedef Kayıt ID" : "Target Record ID",
    createdAt: tr ? "Oluşturulma Tarihi" : "Created At",
    metadata: tr ? "İşlem Metadata Bilgisi" : "Event Metadata",
    invalidActor: tr
      ? "İşlemi yapan kullanıcı için geçerli bir UUID girin."
      : "Enter a valid UUID for the actor user.",
    invalidTarget: tr
      ? "Etkilenen kullanıcı için geçerli bir UUID girin."
      : "Enter a valid UUID for the target user.",
    invalidDate: tr
      ? "Geçerli bir tarih aralığı girin."
      : "Enter a valid date range.",
    dateOrder: tr
      ? "Başlangıç tarihi bitiş tarihinden sonra olamaz."
      : "The start date cannot be later than the end date.",
    loadError: tr
      ? "Denetim kayıtları yüklenemedi."
      : "Could not load audit logs.",
    user: tr ? "Kullanıcı" : "User",
    session: tr ? "Oturum" : "Session",
  };

  const fetchData = useCallback(() => {
    return getAdminAuditLogs({
      action: appliedFilters.action || undefined,
      actorUserId: appliedFilters.actorUserId || undefined,
      targetUserId: appliedFilters.targetUserId || undefined,
      from: appliedFilters.from
        ? new Date(appliedFilters.from).toISOString()
        : undefined,
      to: appliedFilters.to
        ? new Date(appliedFilters.to).toISOString()
        : undefined,
      page,
      pageSize: PAGE_SIZE,
    });
  }, [appliedFilters, page]);

    useEffect(() => {
    let isActive = true;

    fetchData()
      .then((result) => {
        if (!isActive) return;

        setLogs(result.logs);
        setPagination(result.pagination);
      })
      .catch((error: unknown) => {
        if (!isActive) return;

        setLoadError(
          error instanceof Error
            ? error.message
            : "Could not load audit logs.",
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
  }, [fetchData, reloadVersion]);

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

  function getActionLabel(action: AuditAction): string {
    const labels: Record<AuditAction, string> = {
      USER_CREATED: tr ? "Kullanıcı Oluşturuldu" : "User Created",
      USER_ROLE_CHANGED: tr ? "Kullanıcı Rolü Değiştirildi" : "User Role Changed",
      USER_ACTIVATED: tr ? "Kullanıcı Aktifleştirildi" : "User Activated",
      USER_DEACTIVATED: tr ? "Kullanıcı Pasifleştirildi" : "User Deactivated",
      SESSION_REVOKED: tr ? "Oturum Sonlandırıldı" : "Session Revoked",
      USER_SESSIONS_REVOKED: tr
        ? "Kullanıcı Oturumları Sonlandırıldı"
        : "User Sessions Revoked",
    };

    return labels[action];
  }

  function handleFilterChange(
    field: keyof AuditLogFilters,
    value: string,
  ) {
    setFilters((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function handleApplyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const actorUserId = filters.actorUserId.trim();
    const targetUserId = filters.targetUserId.trim();

    if (actorUserId && !UUID_PATTERN.test(actorUserId)) {
      setFormError(text.invalidActor);
    setLoading(true);
    setLoadError("");
    setReloadVersion((current) => current + 1);
      return;
    }

    if (targetUserId && !UUID_PATTERN.test(targetUserId)) {
      setFormError(text.invalidTarget);
      return;
    }

    const fromDate = filters.from
      ? new Date(filters.from)
      : null;

    const toDate = filters.to
      ? new Date(filters.to)
      : null;

    if (
      (fromDate && Number.isNaN(fromDate.getTime())) ||
      (toDate && Number.isNaN(toDate.getTime()))
    ) {
      setFormError(text.invalidDate);
      return;
    }

    if (fromDate && toDate && fromDate > toDate) {
      setFormError(text.dateOrder);
      return;
    }

    setFormError("");

    setAppliedFilters({
      ...filters,
      actorUserId,
      targetUserId,
    });

    setPage(1);
  }

  function handleResetFilters() {
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setFormError("");
    setPage(1);
    setReloadVersion((current) => current + 1);
    setLoading(true);
    setLoadError("");
  }

  function handleRefresh() {
    setLoading(true);
    setLoadError("");
    setReloadVersion((current) => current + 1);
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1 || nextPage > pagination.totalPages) {
      return;
    }
    setLoading(true);
    setLoadError("");

    setPage(nextPage);
  }

  function formatMetadata(metadata: unknown): string {
    if (metadata === null || metadata === undefined) {
      return "—";
    }

    try {
      return JSON.stringify(metadata, null, 2) ?? "—";
    } catch {
      return String(metadata);
    }
  }

  return (
    <div className="audit-logs">
      <div className="audit-logs-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="audit-logs-refresh"
          onClick={handleRefresh}
          disabled={loading}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </div>

      {loadError && (
        <div className="audit-logs-notice error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{loadError || text.loadError}</span>
        </div>
      )}

      <section className="audit-logs-card">
        <div className="audit-logs-toolbar">
          <div>
            <h2>{text.filters}</h2>
            <p>
              {tr
                ? "Görüntülemek istediğiniz kayıtları filtreleyin."
                : "Filter the audit records you want to review."}
            </p>
          </div>
        </div>

        <form
          className="audit-logs-filter-form"
          onSubmit={handleApplyFilters}
        >
          <div className="audit-logs-filter">
            <label htmlFor="audit-action">{text.action}</label>
            <select
              id="audit-action"
              value={filters.action}
              onChange={(event) =>
                handleFilterChange("action", event.target.value)
              }
            >
              <option value="">{text.allActions}</option>
              {ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {getActionLabel(action)}
                </option>
              ))}
            </select>
          </div>

          <div className="audit-logs-filter">
            <label htmlFor="audit-actor">{text.actor}</label>
            <input
              id="audit-actor"
              type="text"
              value={filters.actorUserId}
              onChange={(event) =>
                handleFilterChange("actorUserId", event.target.value)
              }
              placeholder={text.actorPlaceholder}
              autoComplete="off"
            />
          </div>

          <div className="audit-logs-filter">
            <label htmlFor="audit-target">{text.target}</label>
            <input
              id="audit-target"
              type="text"
              value={filters.targetUserId}
              onChange={(event) =>
                handleFilterChange("targetUserId", event.target.value)
              }
              placeholder={text.targetPlaceholder}
              autoComplete="off"
            />
          </div>

          <div className="audit-logs-filter">
            <label htmlFor="audit-from">{text.from}</label>
            <input
              id="audit-from"
              type="datetime-local"
              value={filters.from}
              onChange={(event) =>
                handleFilterChange("from", event.target.value)
              }
            />
          </div>

          <div className="audit-logs-filter">
            <label htmlFor="audit-to">{text.to}</label>
            <input
              id="audit-to"
              type="datetime-local"
              value={filters.to}
              onChange={(event) =>
                handleFilterChange("to", event.target.value)
              }
            />
          </div>

          <div className="audit-logs-filter-actions">
            <button
              type="submit"
              className="audit-logs-apply-button"
            >
              <i className="fa-solid fa-filter" />
              {text.apply}
            </button>

            <button
              type="button"
              className="audit-logs-reset-button"
              onClick={handleResetFilters}
            >
              {text.reset}
            </button>
          </div>
        </form>

        {formError && (
          <div className="audit-logs-notice error" role="alert">
            <i className="fa-solid fa-circle-exclamation" />
            <span>{formError}</span>
          </div>
        )}
      </section>

      <section className="audit-logs-card">
        <div className="audit-logs-toolbar">
          <div>
            <h2>{text.listTitle}</h2>
            <p>
              {pagination.total} {text.total}
            </p>
          </div>
        </div>

        <div className="audit-logs-table-wrapper">
          <table className="audit-logs-table">
            <thead>
              <tr>
                <th>{text.date}</th>
                <th>{text.actionColumn}</th>
                <th>{text.actorColumn}</th>
                <th>{text.targetColumn}</th>
                <th>{text.targetType}</th>
                <th>{text.details}</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="audit-logs-empty">
                    {text.loading}
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="audit-logs-empty">
                    {text.empty}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatDate(log.createdAt)}</td>

                    <td>
                      <div className="audit-logs-action">
                        <strong>{getActionLabel(log.action)}</strong>
                        <small>{log.action}</small>
                      </div>
                    </td>

                    <td>
                      <div className="audit-logs-account">
                        <strong>{log.actorEmail}</strong>
                        <small>{log.actorUserId}</small>
                      </div>
                    </td>

                    <td>
                      <div className="audit-logs-account">
                        <strong>{log.targetUserEmail}</strong>
                        <small>{log.targetUserId}</small>
                      </div>
                    </td>

                    <td>
                      <span className="audit-logs-target-type">
                        {log.targetType === "USER"
                          ? text.user
                          : text.session}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="audit-logs-details-button"
                        onClick={() => setSelectedLog(log)}
                      >
                        <i className="fa-solid fa-eye" />
                        {text.viewDetails}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="audit-logs-pagination">
          <span>
            {text.page} {page} {text.of} {pagination.totalPages}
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

      {selectedLog && (
        <div className="audit-logs-modal-backdrop">
          <section
            className="audit-logs-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-logs-modal-title"
          >
            <div className="audit-logs-modal-header">
              <div>
                <span className="audit-logs-modal-eyebrow">
                  {selectedLog.action}
                </span>
                <h2 id="audit-logs-modal-title">
                  {text.modalTitle}
                </h2>
              </div>

              <button
                type="button"
                className="audit-logs-modal-close"
                onClick={() => setSelectedLog(null)}
                aria-label={text.close}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="audit-logs-detail-grid">
              <div className="audit-logs-detail-item">
                <span>{text.date}</span>
                <strong>{formatDate(selectedLog.createdAt)}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.actionColumn}</span>
                <strong>{getActionLabel(selectedLog.action)}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.actorEmail}</span>
                <strong>{selectedLog.actorEmail}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.actorId}</span>
                <strong>{selectedLog.actorUserId}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.actorSession}</span>
                <strong>{selectedLog.actorSessionId ?? "—"}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.targetEmail}</span>
                <strong>{selectedLog.targetUserEmail}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.targetId}</span>
                <strong>{selectedLog.targetUserId}</strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.targetType}</span>
                <strong>
                  {selectedLog.targetType === "USER"
                    ? text.user
                    : text.session}
                </strong>
              </div>

              <div className="audit-logs-detail-item">
                <span>{text.targetRecord}</span>
                <strong>{selectedLog.targetId}</strong>
              </div>
            </div>

            <div className="audit-logs-metadata">
              <h3>{text.metadata}</h3>
              <pre>{formatMetadata(selectedLog.metadata)}</pre>
            </div>

            <div className="audit-logs-modal-footer">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
              >
                {text.close}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default AuditLogsPage;