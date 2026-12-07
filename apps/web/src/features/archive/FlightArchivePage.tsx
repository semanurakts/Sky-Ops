
import { useEffect, useState } from "react";
import type { DashboardLanguage } from "../dashboard/components/DashboardSidebar";
import "./FlightArchivePage.css";

type ArchiveFlightStatus = "ARRIVED" | "CANCELLED";

interface ArchiveFlight {
  id: string;
  flightNo: string;
  route: string;
  departureDate: string;
  departureTime: string;
  status: ArchiveFlightStatus;
  pilot: {
    id: string;
    name: string;
  } | null;
}

interface ArchivePagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

interface ArchiveResponse {
  flights: ArchiveFlight[];
  pagination: ArchivePagination;
}

interface ApiError {
  error?: {
    message?: string;
  };
}

const EMPTY_PAGINATION: ArchivePagination = {
  page: 1,
  pageSize: 15,
  total: 0,
  totalPages: 0,
  hasNext: false,
  hasPrevious: false,
};

function formatArchiveDate(
  value: string,
  language: DashboardLanguage,
): string {
  const parts = value.split("-");

  if (parts.length !== 3) {
    return value;
  }

  const [year, month, day] = parts;

  return language === "tr"
    ? `${day}.${month}.${year}`
    : `${day}/${month}/${year}`;
}

type PaginationItem = number | "ellipsis-left" | "ellipsis-right";

function getPaginationItems(
  page: number,
  totalPages: number,
): PaginationItem[] {
  if (totalPages <= 1) return [];

  let startPage = Math.max(1, page - 7);
  let endPage = Math.min(totalPages, startPage + 14);

  if (endPage - startPage < 14) {
    startPage = Math.max(1, endPage - 14);
  }

  const items: PaginationItem[] = [];

  if (startPage > 1) {
    items.push(1);

    if (startPage > 2) {
      items.push("ellipsis-left");
    }
  }

  for (let current = startPage; current <= endPage; current++) {
    items.push(current);
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      items.push("ellipsis-right");
    }

    items.push(totalPages);
  }

  return items;
}

function FlightArchivePage({
  language,
}: {
  language: DashboardLanguage;
}) {
  const tr = language === "tr";

  const [flights, setFlights] = useState<ArchiveFlight[]>([]);
  const [pagination, setPagination] =
    useState<ArchivePagination>(EMPTY_PAGINATION);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const copy = {
    searchPlaceholder: tr
      ? "PNR, Uçuş No veya Rota ara..."
      : "Search PNR, Flight No or Route...",

    searchLabel: tr ? "Arşiv kayıtlarında ara" : "Search archive records",

    recordsFound: tr ? "Kayıt Bulundu" : "Records Found",

    dateTime: tr ? "Tarih / Saat" : "Date / Time",
    flightNo: tr ? "Uçuş No" : "Flight No",
    route: tr ? "Rota" : "Route",
    pilot: tr ? "Pilot" : "Pilot",
    status: tr ? "Durum" : "Status",
    recordTrace: tr ? "Kayıt İzi" : "Record Trace",

    completed: tr ? "Tamamlandı" : "Completed",
    cancelled: tr ? "İptal Edildi" : "Cancelled",
    readOnly: tr ? "Salt Okunur" : "Read-Only",
    unknown: tr ? "Bilinmiyor" : "Unknown",

    loading: tr
      ? "Arşiv kayıtları yükleniyor..."
      : "Loading archive records...",

    noRecords: tr
      ? "Arşivde kayıt bulunamadı."
      : "No archived records found.",

    error: tr
      ? "Arşiv kayıtları yüklenirken bir hata oluştu."
      : "An error occurred while loading archive records.",

    previous: tr ? "Önceki sayfa" : "Previous page",
    next: tr ? "Sonraki sayfa" : "Next page",
    first: tr ? "İlk sayfa" : "First page",
    last: tr ? "Son sayfa" : "Last page",
    page: tr ? "Sayfa" : "Page",
  };

  useEffect(() => {
    const controller = new AbortController();

    const timeout = window.setTimeout(() => {
      async function loadArchive() {
        setLoading(true);
        setError("");

        const params = new URLSearchParams({
          page: String(page),
        });

        if (search.trim()) {
          params.set("search", search.trim());
        }

        try {
          const response = await fetch(
            `/api/archive?${params.toString()}`,
            {
              credentials: "include",
              signal: controller.signal,
            },
          );

          const result: unknown = await response
            .json()
            .catch(() => null);

          if (!response.ok) {
            const apiError = result as ApiError | null;

            throw new Error(
              apiError?.error?.message ??
                `Request failed with status ${response.status}`,
            );
          }

          const data = result as ArchiveResponse;

          if (!Array.isArray(data.flights) || !data.pagination) {
            throw new Error(copy.error);
          }

          if (!controller.signal.aborted) {
            setFlights(data.flights);
            setPagination(data.pagination);
          }
        } catch (requestError) {
          if (!controller.signal.aborted) {
            setFlights([]);
            setPagination(EMPTY_PAGINATION);

            setError(
              requestError instanceof Error
                ? requestError.message
                : copy.error,
            );
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      }

      void loadArchive();
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [page, search, copy.error]);

  function handleSearchChange(value: string) {
    setSearch(value);
    setPage(1);
  }

  return (
    <section className="flight-archive">
      <div className="archive-content-box">
        <div className="archive-toolbar">
          <label className="archive-search-box">
            <i
              className="fa-solid fa-magnifying-glass"
              aria-hidden="true"
            />

            <input
              type="search"
              aria-label={copy.searchLabel}
              placeholder={copy.searchPlaceholder}
              value={search}
              onChange={(event) =>
                handleSearchChange(event.target.value)
              }
            />
          </label>

          <span
            className="archive-count"
            aria-live="polite"
          >
            <strong>{pagination.total}</strong>
            {" "}
            {copy.recordsFound}
          </span>
        </div>

        {error && (
          <div className="archive-error" role="alert">
            <i className="fa-solid fa-circle-exclamation" />
            <span>
              {error || copy.error}
            </span>
          </div>
        )}

        <div
          className="archive-table-scroll"
          aria-busy={loading}
        >
          <table className="archive-table">
            <thead>
              <tr>
                <th>{copy.dateTime}</th>
                <th>{copy.flightNo}</th>
                <th>{copy.route}</th>
                <th>{copy.pilot}</th>
                <th>{copy.status}</th>
                <th>{copy.recordTrace}</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="archive-table-message">
                    <i className="fa-solid fa-spinner fa-spin" />
                    {" "}
                    {copy.loading}
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={6} className="archive-table-message">
                    {copy.error}
                  </td>
                </tr>
              ) : flights.length === 0 ? (
                <tr>
                  <td colSpan={6} className="archive-table-message">
                    {copy.noRecords}
                  </td>
                </tr>
              ) : (
                flights.map((flight) => (
                  <tr key={flight.id}>
                    <td>
                      <div className="archive-date-value">
                        <span>
                          {formatArchiveDate(
                            flight.departureDate,
                            language,
                          )}
                        </span>

                        <strong>{flight.departureTime}</strong>
                      </div>
                    </td>

                    <td>
                      <strong className="archive-flight-number">
                        {flight.flightNo}
                      </strong>
                    </td>

                    <td>
                      <span className="archive-route-value">
                        {flight.route.replace(" > ", " → ")}
                      </span>
                    </td>

                    <td>
                      {flight.pilot?.name ?? copy.unknown}
                    </td>

                    <td>
                      {flight.status === "ARRIVED" ? (
                        <span className="archive-status-badge archive-status-completed">
                          <i className="fa-solid fa-check" />
                          {copy.completed}
                        </span>
                      ) : (
                        <span className="archive-status-badge archive-status-cancelled">
                          <i className="fa-solid fa-xmark" />
                          {copy.cancelled}
                        </span>
                      )}
                    </td>

                    <td>
                      <span className="archive-readonly-badge">
                        <i className="fa-solid fa-lock" />
                        {copy.readOnly}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="dashboard-pagination">
  <div className="dashboard-pagination-controls">
    <button
      type="button"
      disabled={!pagination.hasPrevious || loading}
      onClick={() => setPage((current) => current - 1)}
      aria-label={copy.previous}
    >
      <i className="fa-solid fa-chevron-left" />
    </button>

    {getPaginationItems(page, pagination.totalPages).map((item) =>
      typeof item === "number" ? (
        <button
          type="button"
          key={item}
          className={item === page ? "active" : ""}
          disabled={loading}
          onClick={() => setPage(item)}
          aria-current={item === page ? "page" : undefined}
        >
          {item}
        </button>
      ) : (
        <span
          key={item}
          className="dashboard-pagination-ellipsis"
        >
          ...
        </span>
      ),
    )}

    <button
      type="button"
      disabled={!pagination.hasNext || loading}
      onClick={() => setPage((current) => current + 1)}
      aria-label={copy.next}
    >
      <i className="fa-solid fa-chevron-right" />
    </button>
  </div>
</div>
      </div>
    </section>
  );
}

export default FlightArchivePage;
