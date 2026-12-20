
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  getAdminSystemLogs,
  type AdminSystemLog,
  type SystemLogLevel,
} from "./system-logs.api";

import "./SystemLogsPage.css";

interface SystemLogsPageProps {
  language: "tr" | "en";
}

interface LogFilterForm {
  level: SystemLogLevel | "";
  source: string;
  search: string;
  statusCode: string;
  from: string;
  to: string;
}

const PAGE_SIZE = 20;

const EMPTY_FILTERS: LogFilterForm = {
  level: "",
  source: "",
  search: "",
  statusCode: "",
  from: "",
  to: "",
};

const LEVELS: SystemLogLevel[] = ["INFO", "WARN", "ERROR"];

function SystemLogsPage({ language }: SystemLogsPageProps) {
  const tr = language === "tr";

  const [logs, setLogs] = useState<AdminSystemLog[]>([]);
  const [filters, setFilters] =
    useState<LogFilterForm>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<LogFilterForm>(EMPTY_FILTERS);

  const [selectedLog, setSelectedLog] =
    useState<AdminSystemLog | null>(null);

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
    title: tr ? "Sistem Logları" : "System Logs",
    description: tr
      ? "Backend olaylarını, uygulama hatalarını ve sistem aktivitelerini inceleyin."
      : "Review backend events, application errors, and system activity.",
    refresh: tr ? "Yenile" : "Refresh",
    filters: tr ? "Log Filtreleri" : "Log Filters",
    level: tr ? "Log Seviyesi" : "Log Level",
    allLevels: tr ? "Tüm Seviyeler" : "All Levels",
    source: tr ? "Log Kaynağı" : "Log Source",
    sourcePlaceholder: tr
      ? "Örn. API, DATABASE, SERVER"
      : "e.g. API, DATABASE, SERVER",
    search: tr ? "Metin Araması" : "Text Search",
    searchPlaceholder: tr
      ? "Mesaj, kaynak veya endpoint ara"
      : "Search message, source, or endpoint",
    statusCode: tr ? "HTTP Durum Kodu" : "HTTP Status Code",
    allStatusCodes: tr ? "Tüm Durumlar" : "All Status Codes",
    from: tr ? "Başlangıç Tarihi" : "From Date",
    to: tr ? "Bitiş Tarihi" : "To Date",
    apply: tr ? "Filtrele" : "Apply Filters",
    reset: tr ? "Temizle" : "Clear",
    records: tr ? "Sistem Logları" : "System Log Records",
    date: tr ? "Tarih" : "Date",
    sourceColumn: tr ? "Kaynak" : "Source",
    levelColumn: tr ? "Seviye" : "Level",
    message: tr ? "Olay / Mesaj" : "Event / Message",
    endpoint: tr ? "Endpoint" : "Endpoint",
    status: tr ? "HTTP" : "HTTP",
    duration: tr ? "Süre" : "Duration",
    details: tr ? "Detaylar" : "Details",
    viewDetails: tr ? "Görüntüle" : "View Details",
    loading: tr
      ? "Sistem logları yükleniyor..."
      : "Loading system logs...",
    empty: tr
      ? "Bu filtreler için sistem logu bulunamadı."
      : "No system logs found for these filters.",
    loadError: tr
      ? "Sistem logları yüklenemedi."
      : "Could not load system logs.",
    previous: tr ? "Önceki" : "Previous",
    next: tr ? "Sonraki" : "Next",
    page: tr ? "Sayfa" : "Page",
    of: tr ? "/" : "of",
    total: tr ? "kayıt" : "records",
    modalTitle: tr ? "Sistem Logu Detayları" : "System Log Details",
    close: tr ? "Kapat" : "Close",
    requestId: tr ? "İstek Kimliği" : "Request ID",
    method: tr ? "HTTP Metodu" : "HTTP Method",
    path: tr ? "Endpoint Yolu" : "Endpoint Path",
    statusCodeDetail: tr ? "HTTP Durum Kodu" : "HTTP Status Code",
    durationDetail: tr ? "İşlem Süresi" : "Duration",
    createdAt: tr ? "Oluşturulma Tarihi" : "Created At",
    metadata: tr ? "Metadata Bilgisi" : "Metadata",
    invalidSource: tr
      ? "Kaynak alanı en fazla 120 karakter olabilir."
      : "Source must not exceed 120 characters.",
    invalidSearch: tr
      ? "Arama metni 1-200 karakter arasında olmalıdır."
      : "Search text must contain 1-200 characters.",
    invalidStatus: tr
      ? "HTTP durum kodu 100 ile 599 arasında olmalıdır."
      : "HTTP status code must be between 100 and 599.",
    invalidDate: tr
      ? "Geçerli bir tarih aralığı girin."
      : "Enter a valid date range.",
    dateOrder: tr
      ? "Başlangıç tarihi bitiş tarihinden sonra olamaz."
      : "The start date cannot be later than the end date.",
    info: tr ? "Bilgi" : "Information",
    warn: tr ? "Uyarı" : "Warning",
    error: tr ? "Hata" : "Error",
    milliseconds: "ms",
    noRequestId: tr ? "İstek kimliği bulunmuyor." : "No request ID available.",
    noMetadata: tr ? "Ek metadata bulunmuyor." : "No additional metadata.",
  };

  const fetchData = useCallback(() => {
    return getAdminSystemLogs({
      level: appliedFilters.level || undefined,
      source: appliedFilters.source || undefined,
      search: appliedFilters.search || undefined,
      statusCode: appliedFilters.statusCode
        ? Number(appliedFilters.statusCode)
        : undefined,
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
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (!isActive) return;

        setLoadError(
          error instanceof Error
            ? error.message
            : text.loadError,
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
  }, [fetchData, reloadVersion, text.loadError]);

  function handleFilterChange(
    field: keyof LogFilterForm,
    value: string,
  ) {
    setFilters((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function handleApplyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const source = filters.source.trim();
    const search = filters.search.trim();
    const statusCode = filters.statusCode.trim();

    if (source.length > 120) {
      setFormError(text.invalidSource);
      return;
    }

    if (search.length > 200 || (search.length > 0 && search.length < 1)) {
      setFormError(text.invalidSearch);
      return;
    }

    if (
      statusCode &&
      (
        !/^\d+$/.test(statusCode) ||
        Number(statusCode) < 100 ||
        Number(statusCode) > 599
      )
    ) {
      setFormError(text.invalidStatus);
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
    setLoadError("");
    setLoading(true);

    setAppliedFilters({
      ...filters,
      source,
      search,
      statusCode,
    });

    setPage(1);
  }

  function handleResetFilters() {
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setFormError("");
    setLoadError("");
    setPage(1);
    setLoading(true);
    setReloadVersion((current) => current + 1);
  }

  function handleRefresh() {
    setLoading(true);
    setLoadError("");
    setReloadVersion((current) => current + 1);
  }

  function handlePageChange(nextPage: number) {
    if (
      nextPage < 1 ||
      nextPage > pagination.totalPages ||
      loading
    ) {
      return;
    }

    setLoading(true);
    setLoadError("");
    setPage(nextPage);
  }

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

  function formatDuration(value: number | null): string {
    return value === null
      ? "—"
      : `${value.toFixed(2)} ${text.milliseconds}`;
  }

  function formatMetadata(metadata: unknown): string {
    if (metadata === null || metadata === undefined) {
      return text.noMetadata;
    }

    try {
      return JSON.stringify(metadata, null, 2) ?? text.noMetadata;
    } catch {
      return String(metadata);
    }
  }

  function getLevelLabel(level: SystemLogLevel): string {
    switch (level) {
      case "INFO":
        return text.info;
      case "WARN":
        return text.warn;
      case "ERROR":
        return text.error;
    }
  }

  return (
    <div className="system-logs">
      <div className="system-logs-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="system-logs-refresh"
          onClick={handleRefresh}
          disabled={loading}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </div>

      {loadError && (
        <div className="system-logs-notice error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{loadError || text.loadError}</span>
          <button type="button" onClick={handleRefresh}>
            {text.refresh}
          </button>
        </div>
      )}

      <section className="system-logs-card">
        <div className="system-logs-toolbar">
          <div>
            <h2>{text.filters}</h2>
            <p>
              {tr
                ? "İncelemek istediğiniz teknik olayları filtreleyin."
                : "Filter the technical events you want to review."}
            </p>
          </div>
        </div>

        <form
          className="system-logs-filter-form"
          onSubmit={handleApplyFilters}
        >
          <div className="system-logs-filter">
            <label htmlFor="system-log-level">{text.level}</label>
            <select
              id="system-log-level"
              value={filters.level}
              onChange={(event) =>
                handleFilterChange("level", event.target.value)
              }
            >
              <option value="">{text.allLevels}</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {getLevelLabel(level)} ({level})
                </option>
              ))}
            </select>
          </div>

          <div className="system-logs-filter">
            <label htmlFor="system-log-source">{text.source}</label>
            <input
              id="system-log-source"
              type="text"
              value={filters.source}
              onChange={(event) =>
                handleFilterChange("source", event.target.value)
              }
              placeholder={text.sourcePlaceholder}
              maxLength={120}
              autoComplete="off"
            />
          </div>

          <div className="system-logs-filter">
            <label htmlFor="system-log-search">{text.search}</label>
            <input
              id="system-log-search"
              type="search"
              value={filters.search}
              onChange={(event) =>
                handleFilterChange("search", event.target.value)
              }
              placeholder={text.searchPlaceholder}
              maxLength={200}
              autoComplete="off"
            />
          </div>

          <div className="system-logs-filter">
            <label htmlFor="system-log-status">{text.statusCode}</label>
            <select
              id="system-log-status"
              value={filters.statusCode}
              onChange={(event) =>
                handleFilterChange("statusCode", event.target.value)
              }
            >
              <option value="">{text.allStatusCodes}</option>
              <option value="403">403</option>
              <option value="404">404</option>
              <option value="429">429</option>
              <option value="500">500</option>
              <option value="502">502</option>
              <option value="503">503</option>
            </select>
          </div>

          <div className="system-logs-filter">
            <label htmlFor="system-log-from">{text.from}</label>
            <input
              id="system-log-from"
              type="datetime-local"
              value={filters.from}
              onChange={(event) =>
                handleFilterChange("from", event.target.value)
              }
            />
          </div>

          <div className="system-logs-filter">
            <label htmlFor="system-log-to">{text.to}</label>
            <input
              id="system-log-to"
              type="datetime-local"
              value={filters.to}
              onChange={(event) =>
                handleFilterChange("to", event.target.value)
              }
            />
          </div>

          <div className="system-logs-filter-actions">
            <button
              type="submit"
              className="system-logs-apply-button"
            >
              <i className="fa-solid fa-filter" />
              {text.apply}
            </button>

            <button
              type="button"
              className="system-logs-reset-button"
              onClick={handleResetFilters}
            >
              {text.reset}
            </button>
          </div>
        </form>

        {formError && (
          <div className="system-logs-notice error" role="alert">
            <i className="fa-solid fa-circle-exclamation" />
            <span>{formError}</span>
          </div>
        )}
      </section>

      <section className="system-logs-card">
        <div className="system-logs-toolbar">
          <div>
            <h2>{text.records}</h2>
            <p>
              {pagination.total.toLocaleString(tr ? "tr-TR" : "en-US")}{" "}
              {text.total}
            </p>
          </div>
        </div>

        <div className="system-logs-table-wrapper">
          <table className="system-logs-table">
            <thead>
              <tr>
                <th>{text.date}</th>
                <th>{text.levelColumn}</th>
                <th>{text.sourceColumn}</th>
                <th>{text.message}</th>
                <th>{text.endpoint}</th>
                <th>{text.status}</th>
                <th>{text.duration}</th>
                <th>{text.details}</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="system-logs-empty">
                    <i className="fa-solid fa-spinner fa-spin" />
                    {" "}{text.loading}
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="system-logs-empty">
                    {text.empty}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="system-logs-date">
                      {formatDate(log.createdAt)}
                    </td>

                    <td>
                      <span
                        className={`system-logs-level ${log.level.toLowerCase()}`}
                      >
                        {log.level}
                      </span>
                    </td>

                    <td>
                      <span className="system-logs-source">
                        {log.source}
                      </span>
                    </td>

                    <td>
                      <span
                        className="system-logs-message"
                        title={log.message}
                      >
                        {log.message}
                      </span>
                    </td>

                    <td>
                      <div className="system-logs-endpoint">
                        <strong>{log.method ?? "—"}</strong>
                        <span title={log.path ?? ""}>
                          {log.path ?? "—"}
                        </span>
                      </div>
                    </td>

                    <td>
                      {log.statusCode ?? "—"}
                    </td>

                    <td>{formatDuration(log.durationMs)}</td>

                    <td>
                      <button
                        type="button"
                        className="system-logs-details-button"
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

        <div className="system-logs-pagination">
          <span>
            {text.page} {page} {text.of}{" "}
            {Math.max(1, pagination.totalPages)}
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
        <div className="system-logs-modal-backdrop">
          <section
            className="system-logs-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="system-logs-modal-title"
          >
            <div className="system-logs-modal-header">
              <div>
                <span
                  className={`system-logs-level ${selectedLog.level.toLowerCase()}`}
                >
                  {selectedLog.level}
                </span>

                <h2 id="system-logs-modal-title">
                  {text.modalTitle}
                </h2>
              </div>

              <button
                type="button"
                className="system-logs-modal-close"
                onClick={() => setSelectedLog(null)}
                aria-label={text.close}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="system-logs-detail-message">
              <span>{text.message}</span>
              <p>{selectedLog.message}</p>
            </div>

            <div className="system-logs-detail-grid">
              <div className="system-logs-detail-item">
                <span>{text.date}</span>
                <strong>{formatDate(selectedLog.createdAt)}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.sourceColumn}</span>
                <strong>{selectedLog.source}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.requestId}</span>
                <strong>{selectedLog.requestId ?? text.noRequestId}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.method}</span>
                <strong>{selectedLog.method ?? "—"}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.path}</span>
                <strong>{selectedLog.path ?? "—"}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.statusCodeDetail}</span>
                <strong>{selectedLog.statusCode ?? "—"}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.durationDetail}</span>
                <strong>{formatDuration(selectedLog.durationMs)}</strong>
              </div>

              <div className="system-logs-detail-item">
                <span>{text.createdAt}</span>
                <strong>{formatDate(selectedLog.createdAt)}</strong>
              </div>
            </div>

            <div className="system-logs-metadata">
              <h3>{text.metadata}</h3>
              <pre>{formatMetadata(selectedLog.metadata)}</pre>
            </div>

            <div className="system-logs-modal-footer">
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

export default SystemLogsPage;
