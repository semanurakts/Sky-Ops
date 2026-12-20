
import { useEffect, useState } from "react";
import {
  getDatabaseMonitoring,
  type DatabaseMonitoringResponse,
} from "./database-monitoring.api";
import "./DatabaseMonitoringPage.css";

interface DatabaseMonitoringPageProps {
  language: "tr" | "en";
}

function DatabaseMonitoringPage({
  language,
}: DatabaseMonitoringPageProps) {
  const tr = language === "tr";

  const [data, setData] =
    useState<DatabaseMonitoringResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);

  const text = {
    title: tr ? "Veritabanı İzleme" : "Database Monitoring",
    description: tr
      ? "PostgreSQL bağlantısını, veritabanı performansını ve migration durumunu izleyin."
      : "Monitor PostgreSQL connectivity, database performance, and migration status.",
    refresh: tr ? "Yenile" : "Refresh",
    loading: tr
      ? "Veritabanı izleme verileri yükleniyor..."
      : "Loading database monitoring data...",
    connected: tr ? "Bağlı" : "Connected",
    disconnected: tr ? "Bağlantı Kesildi" : "Disconnected",
    healthy: tr ? "Sağlıklı" : "Healthy",
    degraded: tr ? "Sorunlu" : "Degraded",
    unavailable: tr ? "Kullanılamıyor" : "Unavailable",
    databaseStatus: tr ? "Veritabanı Durumu" : "Database Status",
    migrationStatus: tr ? "Migration Durumu" : "Migration Status",
    backupStatus: tr ? "Yedekleme Durumu" : "Backup Status",
    databaseInformation: tr
      ? "PostgreSQL Bilgileri"
      : "PostgreSQL Information",
    databaseName: tr ? "Veritabanı Adı" : "Database Name",
    postgresVersion: tr ? "PostgreSQL Sürümü" : "PostgreSQL Version",
    databaseSize: tr ? "Veritabanı Boyutu" : "Database Size",
    responseTime: tr ? "Yanıt Süresi" : "Response Time",
    connectionMetrics: tr
      ? "Bağlantı Metrikleri"
      : "Connection Metrics",
    totalConnections: tr ? "Toplam Bağlantı" : "Total Connections",
    activeConnections: tr ? "Aktif Bağlantı" : "Active Connections",
    maxConnections: tr ? "Maksimum Bağlantı" : "Maximum Connections",
    migrationInformation: tr
      ? "Migration Bilgileri"
      : "Migration Information",
    localMigrations: tr ? "Yerel Migration" : "Local Migrations",
    appliedMigrations: tr ? "Uygulanan Migration" : "Applied Migrations",
    pendingMigrations: tr ? "Bekleyen Migration" : "Pending Migrations",
    failedMigrations: tr ? "Başarısız Migration" : "Failed Migrations",
    rolledBackMigrations: tr ? "Geri Alınan Migration" : "Rolled Back Migrations",
    latestApplied: tr ? "Son Uygulanan Migration" : "Latest Applied Migration",
    recentMigrations: tr ? "Son Migration Kayıtları" : "Recent Migration History",
    migrationName: tr ? "Migration Adı" : "Migration Name",
    migrationResult: tr ? "Durum" : "Status",
    startedAt: tr ? "Başlangıç" : "Started At",
    finishedAt: tr ? "Tamamlanma" : "Finished At",
    appliedSteps: tr ? "Uygulanan Adım" : "Applied Steps",
    applied: tr ? "Uygulandı" : "Applied",
    failed: tr ? "Başarısız" : "Failed",
    rolledBack: tr ? "Geri Alındı" : "Rolled Back",
    upToDate: tr ? "Güncel" : "Up to Date",
    pending: tr ? "Bekliyor" : "Pending",
    backupInformation: tr ? "Yedekleme Bilgileri" : "Backup Information",
    notConfigured: tr ? "Yapılandırılmadı" : "Not Configured",
    backupWarning: tr
      ? "Depoda yönetilen otomatik PostgreSQL yedekleme yapılandırması bulunmuyor. Docker volume kalıcı veri saklama sağlar ancak bağımsız bir yedek değildir."
      : "No repository-managed PostgreSQL backup automation is configured. A Docker volume provides persistent storage but is not an independent backup.",
    latestMigrationEmpty: tr
      ? "Henüz uygulanmış migration bulunmuyor."
      : "No applied migrations were found.",
    noMigrationHistory: tr
      ? "Migration geçmişi bulunmuyor."
      : "No migration history is available.",
    migrationUnavailable: tr
      ? "Migration durumu alınamadı."
      : "Migration status is unavailable.",
    databaseUnavailable: tr
      ? "Veritabanı bilgileri alınamadı."
      : "Database information is unavailable.",
    checkedAt: tr ? "Son Kontrol" : "Last Checked",
    retry: tr ? "Tekrar Dene" : "Retry",
    noData: tr
      ? "Veritabanı izleme verisi alınamadı."
      : "Database monitoring data is unavailable.",
    bytes: tr ? "Bayt" : "Bytes",
    steps: tr ? "adım" : "steps",
  };

  useEffect(() => {
    let active = true;

    getDatabaseMonitoring()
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
            : "Could not load database monitoring data.",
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

  function formatNumber(value: number | null): string {
    if (value === null) return "—";

    return value.toLocaleString(tr ? "tr-TR" : "en-US");
  }

  function formatMilliseconds(value: number | null): string {
    return value === null ? "—" : `${value.toFixed(2)} ms`;
  }

  function formatBytes(value: string | null): string {
    if (value === null) return "—";

    const bytes = Number(value);

    if (!Number.isFinite(bytes) || bytes < 0) {
      return "—";
    }

    if (bytes < 1024) {
      return `${bytes} ${text.bytes}`;
    }

    const units = ["KB", "MB", "GB", "TB"];
    let size = bytes;
    let unitIndex = -1;

    do {
      size /= 1024;
      unitIndex += 1;
    } while (size >= 1024 && unitIndex < units.length - 1);

    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }

  function getMigrationStatusLabel(
    status: DatabaseMonitoringResponse["migrations"]["status"],
  ): string {
    switch (status) {
      case "up_to_date":
        return text.upToDate;
      case "pending":
        return text.pending;
      case "failed":
        return text.failed;
      default:
        return text.unavailable;
    }
  }

  function getMigrationStatusClass(
    status: DatabaseMonitoringResponse["migrations"]["status"],
  ): string {
    switch (status) {
      case "up_to_date":
        return "healthy";
      case "pending":
      case "failed":
        return "degraded";
      default:
        return "unavailable";
    }
  }

  function getRecentMigrationLabel(
    status: "applied" | "failed" | "rolled_back",
  ): string {
    switch (status) {
      case "applied":
        return text.applied;
      case "failed":
        return text.failed;
      case "rolled_back":
        return text.rolledBack;
    }
  }

  function getOverallStatusLabel(
    status: DatabaseMonitoringResponse["status"],
  ): string {
    if (status === "healthy") return text.healthy;
    if (status === "degraded") return text.degraded;
    return text.unavailable;
  }

  const databaseConnected = data?.database.status === "connected";

  const databaseStatusClass = databaseConnected
    ? "healthy"
    : "degraded";

  const overallStatusClass =
    data?.status === "healthy"
      ? "healthy"
      : data?.status === "degraded"
        ? "degraded"
        : "unavailable";

  return (
    <div className="database-monitoring">
      <div className="database-monitoring-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="database-monitoring-refresh"
          onClick={handleRefresh}
          disabled={loading}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </div>

      {error && (
        <div
          className="database-monitoring-notice error"
          role="alert"
        >
          <i className="fa-solid fa-circle-exclamation" />
          <span>{error}</span>
          <button type="button" onClick={handleRefresh}>
            {text.retry}
          </button>
        </div>
      )}

      {loading && !data ? (
        <div
          className="database-monitoring-card database-monitoring-loading"
          role="status"
        >
          <i className="fa-solid fa-spinner fa-spin" />
          {text.loading}
        </div>
      ) : data ? (
        <>
          <section className="database-monitoring-status-grid">
            <article className="database-monitoring-status-card">
              <div
                className={`database-monitoring-card-icon ${
                  databaseConnected ? "green" : "red"
                }`}
              >
                <i className="fa-solid fa-database" />
              </div>
              <div>
                <span>{text.databaseStatus}</span>
                <strong
                  className={`database-monitoring-status ${databaseStatusClass}`}
                >
                  {databaseConnected
                    ? text.connected
                    : text.disconnected}
                </strong>
              </div>
            </article>

            <article className="database-monitoring-status-card">
              <div className="database-monitoring-card-icon purple">
                <i className="fa-solid fa-code-branch" />
              </div>
              <div>
                <span>{text.migrationStatus}</span>
                <strong
                  className={`database-monitoring-status ${getMigrationStatusClass(
                    data.migrations.status,
                  )}`}
                >
                  {getMigrationStatusLabel(data.migrations.status)}
                </strong>
              </div>
            </article>

            <article className="database-monitoring-status-card">
              <div className="database-monitoring-card-icon orange">
                <i className="fa-solid fa-box-archive" />
              </div>
              <div>
                <span>{text.backupStatus}</span>
                <strong className="database-monitoring-status unavailable">
                  {text.notConfigured}
                </strong>
              </div>
            </article>
          </section>

          <section className="database-monitoring-card">
            <div className="database-monitoring-section-heading">
              <div>
                <h2>{text.databaseInformation}</h2>
                <p>{text.checkedAt}: {formatDate(data.checkedAt)}</p>
              </div>

              <span
                className={`database-monitoring-status ${overallStatusClass}`}
              >
                {getOverallStatusLabel(data.status)}
              </span>
            </div>

            {!databaseConnected && (
              <div className="database-monitoring-inline-warning">
                <i className="fa-solid fa-triangle-exclamation" />
                {text.databaseUnavailable}
              </div>
            )}

            <div className="database-monitoring-info-grid">
              <div>
                <span>{text.databaseName}</span>
                <strong>{data.database.name ?? "—"}</strong>
              </div>
              <div>
                <span>{text.postgresVersion}</span>
                <strong>{data.database.postgresVersion ?? "—"}</strong>
              </div>
              <div>
                <span>{text.databaseSize}</span>
                <strong>{formatBytes(data.database.databaseSizeBytes)}</strong>
              </div>
              <div>
                <span>{text.responseTime}</span>
                <strong>{formatMilliseconds(data.database.responseTimeMs)}</strong>
              </div>
            </div>
          </section>

          <section className="database-monitoring-card">
            <div className="database-monitoring-section-heading">
              <div>
                <h2>{text.connectionMetrics}</h2>
                <p>{text.databaseName}: {data.database.name ?? "—"}</p>
              </div>
              <i className="fa-solid fa-network-wired database-monitoring-heading-icon" />
            </div>

            <div className="database-monitoring-metric-grid">
              <article className="database-monitoring-metric-card">
                <span>{text.totalConnections}</span>
                <strong>{formatNumber(data.database.totalConnections)}</strong>
                <i className="fa-solid fa-arrow-right-arrow-left" />
              </article>

              <article className="database-monitoring-metric-card">
                <span>{text.activeConnections}</span>
                <strong>{formatNumber(data.database.activeConnections)}</strong>
                <i className="fa-solid fa-bolt" />
              </article>

              <article className="database-monitoring-metric-card">
                <span>{text.maxConnections}</span>
                <strong>{formatNumber(data.database.maxConnections)}</strong>
                <i className="fa-solid fa-gauge-high" />
              </article>
            </div>
          </section>

          <section className="database-monitoring-card">
            <div className="database-monitoring-section-heading">
              <div>
                <h2>{text.migrationInformation}</h2>
                <p>{getMigrationStatusLabel(data.migrations.status)}</p>
              </div>
              <i className="fa-solid fa-code-branch database-monitoring-heading-icon" />
            </div>

            {data.migrations.error && (
              <div className="database-monitoring-inline-warning">
                <i className="fa-solid fa-triangle-exclamation" />
                {text.migrationUnavailable}
              </div>
            )}

            <div className="database-monitoring-metric-grid">
              <article className="database-monitoring-metric-card">
                <span>{text.localMigrations}</span>
                <strong>{formatNumber(data.migrations.localCount)}</strong>
                <i className="fa-solid fa-folder" />
              </article>

              <article className="database-monitoring-metric-card">
                <span>{text.appliedMigrations}</span>
                <strong>{formatNumber(data.migrations.appliedCount)}</strong>
                <i className="fa-solid fa-circle-check" />
              </article>

              <article className="database-monitoring-metric-card">
                <span>{text.pendingMigrations}</span>
                <strong className={
                  data.migrations.pendingCount !== null &&
                  data.migrations.pendingCount > 0
                    ? "has-errors"
                    : ""
                }>
                  {formatNumber(data.migrations.pendingCount)}
                </strong>
                <i className="fa-solid fa-hourglass-half" />
              </article>

              <article className="database-monitoring-metric-card">
                <span>{text.failedMigrations}</span>
                <strong className={
                  data.migrations.failedCount !== null &&
                  data.migrations.failedCount > 0
                    ? "has-errors"
                    : ""
                }>
                  {formatNumber(data.migrations.failedCount)}
                </strong>
                <i className="fa-solid fa-triangle-exclamation" />
              </article>

              <article className="database-monitoring-metric-card">
                <span>{text.rolledBackMigrations}</span>
                <strong>{formatNumber(data.migrations.rolledBackCount)}</strong>
                <i className="fa-solid fa-rotate-left" />
              </article>
            </div>

            <div className="database-monitoring-latest">
              <div>
                <span>{text.latestApplied}</span>
                <strong>
                  {data.migrations.latestApplied?.name ??
                    text.latestMigrationEmpty}
                </strong>
              </div>
              <div>
                <span>{text.finishedAt}</span>
                <strong>
                  {formatDate(
                    data.migrations.latestApplied?.finishedAt ?? null,
                  )}
                </strong>
              </div>
            </div>
          </section>

          <section className="database-monitoring-card">
            <div className="database-monitoring-section-heading">
              <div>
                <h2>{text.recentMigrations}</h2>
                <p>{data.migrations.recent.length} / 10</p>
              </div>
            </div>

            {data.migrations.recent.length === 0 ? (
              <div className="database-monitoring-empty">
                {text.noMigrationHistory}
              </div>
            ) : (
              <div className="database-monitoring-table-wrapper">
                <table className="database-monitoring-table">
                  <thead>
                    <tr>
                      <th>{text.migrationName}</th>
                      <th>{text.migrationResult}</th>
                      <th>{text.startedAt}</th>
                      <th>{text.finishedAt}</th>
                      <th>{text.appliedSteps}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.migrations.recent.map((migration) => (
                      <tr key={`${migration.name}-${migration.startedAt}`}>
                        <td>
                          <span className="database-monitoring-migration-name">
                            {migration.name}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`database-monitoring-status ${
                              migration.status === "applied"
                                ? "healthy"
                                : "degraded"
                            }`}
                          >
                            {getRecentMigrationLabel(migration.status)}
                          </span>
                        </td>
                        <td>{formatDate(migration.startedAt)}</td>
                        <td>{formatDate(migration.finishedAt)}</td>
                        <td>
                          {formatNumber(migration.appliedStepsCount)}{" "}
                          {text.steps}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="database-monitoring-card">
            <div className="database-monitoring-section-heading">
              <div>
                <h2>{text.backupInformation}</h2>
                <p>{text.backupStatus}</p>
              </div>
              <i className="fa-solid fa-box-archive database-monitoring-heading-icon" />
            </div>

            <div className="database-monitoring-backup">
              <div className="database-monitoring-backup-status">
                <i className="fa-solid fa-triangle-exclamation" />
                <strong>{text.notConfigured}</strong>
              </div>
              <p>{text.backupWarning}</p>
              <small>{data.backup.message}</small>
            </div>
          </section>
        </>
      ) : (
        <div className="database-monitoring-card database-monitoring-empty">
          {text.noData}
        </div>
      )}
    </div>
  );
}

export default DatabaseMonitoringPage;
