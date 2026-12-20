import { useEffect, useState } from "react";
import {
  getApiMonitoring,
  type ApiMonitoringResponse,
} from "./api-monitoring.api";
import "./ApiMonitoringPage.css";

interface ApiMonitoringPageProps {
  language: "tr" | "en";
}

function ApiMonitoringPage({ language }: ApiMonitoringPageProps) {
  const tr = language === "tr";

  const [data, setData] = useState<ApiMonitoringResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);

  const text = {
    title: tr ? "API İzleme" : "API Monitoring",
    description: tr
      ? "API servisinin çalışma durumunu ve performansını izleyin."
      : "Monitor API service availability and performance.",
    refresh: tr ? "Yenile" : "Refresh",
    loading: tr ? "Monitoring verileri yükleniyor..." : "Loading monitoring data...",
    apiStatus: tr ? "API Durumu" : "API Status",
    databaseStatus: tr ? "Veritabanı Durumu" : "Database Status",
    uptime: tr ? "Çalışma Süresi" : "Uptime",
    totalRequests: tr ? "Toplam İstek" : "Total Requests",
    serverErrors: tr ? "Sunucu Hataları" : "Server Errors",
    averageResponse: tr ? "Ortalama Yanıt Süresi" : "Average Response Time",
    lastResponse: tr ? "Son Yanıt Süresi" : "Last Response Time",
    databaseResponse: tr ? "Veritabanı Yanıt Süresi" : "Database Response Time",
    serviceInformation: tr ? "Servis Bilgileri" : "Service Information",
    serviceName: tr ? "Servis Adı" : "Service Name",
    startedAt: tr ? "Başlangıç Zamanı" : "Started At",
    checkedAt: tr ? "Son Kontrol" : "Last Checked",
    lastRequest: tr ? "Son İstek" : "Last Request",
    recentErrors: tr ? "Son Servis Hataları" : "Recent Service Errors",
    errorCode: tr ? "Hata Kodu" : "Error Code",
    statusCode: tr ? "HTTP Durumu" : "HTTP Status",
    timestamp: tr ? "Tarih" : "Timestamp",
    healthy: tr ? "Sağlıklı" : "Healthy",
    degraded: tr ? "Sorunlu" : "Degraded",
    connected: tr ? "Bağlı" : "Connected",
    disconnected: tr ? "Bağlantı Kesildi" : "Disconnected",
    noErrors: tr ? "Kaydedilmiş servis hatası bulunmuyor." : "No recorded service errors.",
    noData: tr ? "Monitoring verisi alınamadı." : "Monitoring data is unavailable.",
    days: tr ? "gün" : "days",
    hours: tr ? "saat" : "hours",
    minutes: tr ? "dakika" : "minutes",
    seconds: tr ? "saniye" : "seconds",
    memoryNote: tr
      ? "İstek metrikleri son 100 isteği, hata kayıtları ise son 20 hatayı kapsar. Bellek tabanlı metrikler servis yeniden başladığında sıfırlanır."
      : "Request metrics cover the last 100 requests and error records cover the last 20 errors. In-memory metrics reset when the service restarts.",
    retry: tr ? "Tekrar Dene" : "Retry",
  };

  useEffect(() => {
    let active = true;

    getApiMonitoring()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load monitoring data.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadVersion]);

  function handleRefresh() {
    setLoading(true);
    setError("");
    setReloadVersion((current) => current + 1);
  }

  function formatDate(value: string | null): string {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat(
      tr ? "tr-TR" : "en-US",
      {
        dateStyle: "medium",
        timeStyle: "short",
      },
    ).format(date);
  }

  function formatUptime(totalSeconds: number): string {
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (days > 0) {
      return `${days} ${text.days} ${hours} ${text.hours}`;
    }

    if (hours > 0) {
      return `${hours} ${text.hours} ${minutes} ${text.minutes}`;
    }

    if (minutes > 0) {
      return `${minutes} ${text.minutes} ${seconds} ${text.seconds}`;
    }

    return `${seconds} ${text.seconds}`;
  }

  function formatMilliseconds(value: number | null): string {
    return value === null ? "—" : `${value.toFixed(2)} ms`;
  }

  const overallStatus = data?.status ?? "degraded";
  const databaseConnected = data?.database.status === "connected";

  return (
    <div className="api-monitoring">
      <div className="api-monitoring-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="api-monitoring-refresh"
          onClick={handleRefresh}
          disabled={loading}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </div>

      {error && (
        <div className="api-monitoring-notice error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{error}</span>
          <button type="button" onClick={handleRefresh}>
            {text.retry}
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="api-monitoring-card api-monitoring-loading" role="status">
          <i className="fa-solid fa-spinner fa-spin" />
          {text.loading}
        </div>
      ) : data ? (
        <>
          <section className="api-monitoring-status-grid">
            <article className="api-monitoring-status-card">
              <div className="api-monitoring-card-icon blue">
                <i className="fa-solid fa-server" />
              </div>
              <div>
                <span>{text.apiStatus}</span>
                <strong className={`api-monitoring-status ${data.api.status === "healthy" ? "healthy" : "degraded"}`}>
                  {data.api.status === "healthy" ? text.healthy : text.degraded}
                </strong>
              </div>
            </article>

            <article className="api-monitoring-status-card">
              <div className={`api-monitoring-card-icon ${databaseConnected ? "green" : "red"}`}>
                <i className="fa-solid fa-database" />
              </div>
              <div>
                <span>{text.databaseStatus}</span>
                <strong className={`api-monitoring-status ${databaseConnected ? "healthy" : "degraded"}`}>
                  {databaseConnected ? text.connected : text.disconnected}
                </strong>
              </div>
            </article>

            <article className="api-monitoring-status-card">
              <div className="api-monitoring-card-icon purple">
                <i className="fa-solid fa-clock" />
              </div>
              <div>
                <span>{text.uptime}</span>
                <strong>{formatUptime(data.api.uptimeSeconds)}</strong>
              </div>
            </article>
          </section>

          <section className="api-monitoring-metric-grid">
            <article className="api-monitoring-metric-card">
              <span>{text.totalRequests}</span>
              <strong>{data.api.totalRequests.toLocaleString(tr ? "tr-TR" : "en-US")}</strong>
              <i className="fa-solid fa-arrow-right-arrow-left" />
            </article>

            <article className="api-monitoring-metric-card">
              <span>{text.serverErrors}</span>
              <strong className={data.api.totalServerErrors > 0 ? "has-errors" : ""}>
                {data.api.totalServerErrors.toLocaleString(tr ? "tr-TR" : "en-US")}
              </strong>
              <i className="fa-solid fa-triangle-exclamation" />
            </article>

            <article className="api-monitoring-metric-card">
              <span>{text.averageResponse}</span>
              <strong>{formatMilliseconds(data.api.averageResponseTimeMs)}</strong>
              <i className="fa-solid fa-gauge-high" />
            </article>

            <article className="api-monitoring-metric-card">
              <span>{text.lastResponse}</span>
              <strong>{formatMilliseconds(data.api.lastResponseTimeMs)}</strong>
              <i className="fa-solid fa-stopwatch" />
            </article>

            <article className="api-monitoring-metric-card">
              <span>{text.databaseResponse}</span>
              <strong>{formatMilliseconds(data.database.responseTimeMs)}</strong>
              <i className="fa-solid fa-database" />
            </article>
          </section>

          <section className="api-monitoring-card">
            <div className="api-monitoring-section-heading">
              <div>
                <h2>{text.serviceInformation}</h2>
                <p>{data.api.service}</p>
              </div>
              <span className={`api-monitoring-status ${overallStatus}`}>
                {overallStatus === "healthy" ? text.healthy : text.degraded}
              </span>
            </div>

            <div className="api-monitoring-info-grid">
              <div>
                <span>{text.serviceName}</span>
                <strong>{data.api.service}</strong>
              </div>
              <div>
                <span>{text.startedAt}</span>
                <strong>{formatDate(data.api.startedAt)}</strong>
              </div>
              <div>
                <span>{text.checkedAt}</span>
                <strong>{formatDate(data.checkedAt)}</strong>
              </div>
              <div>
                <span>{text.lastRequest}</span>
                <strong>{formatDate(data.api.lastRequestAt)}</strong>
              </div>
            </div>
          </section>

          <section className="api-monitoring-card">
            <div className="api-monitoring-section-heading">
              <div>
                <h2>{text.recentErrors}</h2>
                <p>{data.recentErrors.length} / 20</p>
              </div>
            </div>

            {data.recentErrors.length === 0 ? (
              <div className="api-monitoring-empty">
                <i className="fa-solid fa-circle-check" />
                <span>{text.noErrors}</span>
              </div>
            ) : (
              <div className="api-monitoring-table-wrapper">
                <table className="api-monitoring-table">
                  <thead>
                    <tr>
                      <th>{text.errorCode}</th>
                      <th>{text.statusCode}</th>
                      <th>{text.timestamp}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentErrors.map((item, index) => (
                      <tr key={`${item.timestamp}-${index}`}>
                        <td>
                          <span className="api-monitoring-error-code">
                            {item.code}
                          </span>
                        </td>
                        <td>{item.statusCode}</td>
                        <td>{formatDate(item.timestamp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="api-monitoring-footnote">
            <i className="fa-solid fa-circle-info" />
            {text.memoryNote}
          </p>
        </>
      ) : (
        <div className="api-monitoring-card api-monitoring-empty">
          {text.noData}
        </div>
      )}
    </div>
  );
}

export default ApiMonitoringPage;