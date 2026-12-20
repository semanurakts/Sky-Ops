import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  getAdminSystemConfigurations,
  getAdminSystemConfigurationHistory,
  updateAdminSystemConfiguration,
  type AdminSystemConfiguration,
  type AdminSystemConfigurationHistoryEntry,
  type SystemConfigurationKey,
} from "./system-configuration.api";

import "./SystemConfigurationPage.css";

interface SystemConfigurationPageProps {
  language: "tr" | "en";
}

const PAGE_SIZE = 20;

const CONFIGURATION_KEYS: SystemConfigurationKey[] = [
  "session.timeout_minutes",
  "booking.hold_duration_minutes",
  "booking.max_passengers",
];

function SystemConfigurationPage({
  language,
}: SystemConfigurationPageProps) {
  const tr = language === "tr";

  const [configurations, setConfigurations] = useState<
    AdminSystemConfiguration[]
  >([]);

  const [history, setHistory] = useState<
    AdminSystemConfigurationHistoryEntry[]
  >([]);

  const [historyFilter, setHistoryFilter] = useState<
    SystemConfigurationKey | ""
  >("");

  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyTotalPages, setHistoryTotalPages] = useState(0);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [historyError, setHistoryError] = useState("");

  const [editingKey, setEditingKey] =
    useState<SystemConfigurationKey | null>(null);

  const [editValue, setEditValue] = useState("");
  const [formError, setFormError] = useState("");
  const [updateError, setUpdateError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [pendingKey, setPendingKey] =
    useState<SystemConfigurationKey | null>(null);

  const [saving, setSaving] = useState(false);

  const [configurationReload, setConfigurationReload] = useState(0);
  const [historyReload, setHistoryReload] = useState(0);

  const text = {
    title: tr ? "Sistem Yapılandırması" : "System Configuration",
    description: tr
      ? "Uygulamanın güvenli oturum ve rezervasyon parametrelerini yönetin."
      : "Manage the application's session security and booking parameters.",
    refresh: tr ? "Yenile" : "Refresh",
    security: tr ? "Güvenlik" : "Security",
    booking: tr ? "Rezervasyon" : "Booking",
    currentValue: tr ? "Mevcut Değer" : "Current Value",
    allowedRange: tr ? "İzin Verilen Aralık" : "Allowed Range",
    lastUpdated: tr ? "Son Güncelleme" : "Last Updated",
    edit: tr ? "Düzenle" : "Edit",
    cancel: tr ? "Vazgeç" : "Cancel",
    save: tr ? "Değişikliği İncele" : "Review Change",
    saving: tr ? "Kaydediliyor..." : "Saving...",
    newValue: tr ? "Yeni Değer" : "New Value",
    minutes: tr ? "dakika" : "minutes",
    passengers: tr ? "yolcu" : "passengers",
    historyTitle: tr ? "Yapılandırma Geçmişi" : "Configuration History",
    historyDescription: tr
      ? "Sistem ayarlarında yapılan değişikliklerin denetim kayıtları."
      : "Audit records of changes made to system configuration.",
    allConfigurations: tr ? "Tüm Ayarlar" : "All Settings",
    date: tr ? "Tarih" : "Date",
    setting: tr ? "Ayar" : "Setting",
    oldValue: tr ? "Eski Değer" : "Old Value",
    newValueColumn: tr ? "Yeni Değer" : "New Value",
    actor: tr ? "İşlemi Yapan" : "Changed By",
    loading: tr ? "Yapılandırma yükleniyor..." : "Loading configuration...",
    loadingHistory: tr
      ? "Değişiklik geçmişi yükleniyor..."
      : "Loading configuration history...",
    emptyHistory: tr
      ? "Henüz bir yapılandırma değişikliği bulunmuyor."
      : "No configuration changes have been recorded yet.",
    loadError: tr
      ? "Yapılandırma bilgileri yüklenemedi."
      : "Could not load configuration data.",
    historyLoadError: tr
      ? "Değişiklik geçmişi yüklenemedi."
      : "Could not load configuration history.",
    updateSuccess: tr
      ? "Yapılandırma başarıyla güncellendi."
      : "Configuration updated successfully.",
    noChanges: tr
      ? "Değer değişmedi. Yeni bir geçmiş kaydı oluşturulmadı."
      : "The value is unchanged. No history record was created.",
    invalidValue: tr
      ? "Lütfen izin verilen aralıkta geçerli bir tam sayı girin."
      : "Enter a valid integer within the allowed range.",
    confirmTitle: tr
      ? "Yapılandırma Değişikliğini Onayla"
      : "Confirm Configuration Change",
    confirmDescription: tr
      ? "Aşağıdaki sistem ayarını değiştirmek üzeresiniz. Devam etmek istiyor musunuz?"
      : "You are about to change the following system setting. Do you want to continue?",
    confirm: tr ? "Değişikliği Onayla" : "Confirm Change",
    previous: tr ? "Önceki" : "Previous",
    next: tr ? "Sonraki" : "Next",
    page: tr ? "Sayfa" : "Page",
    of: tr ? "/" : "of",
    records: tr ? "kayıt" : "records",
    initialValue: tr ? "İlk kayıt" : "Initial value",
    timeoutLabel: tr ? "Oturum Zaman Aşımı" : "Session Timeout",
    timeoutDescription: tr
      ? "Yeni kullanıcı oturumlarının geçerli olacağı süre."
      : "Lifetime of newly created user sessions.",
    holdLabel: tr ? "Koltuk Bekletme Süresi" : "Seat Hold Duration",
    holdDescription: tr
      ? "Rezervasyon sırasında koltuk ve geçici rezervasyonun tutulacağı süre."
      : "Duration for which seats and pending bookings are held.",
    passengerLabel: tr
      ? "Maksimum Yolcu Sayısı"
      : "Maximum Passengers",
    passengerDescription: tr
      ? "Tek bir rezervasyonda izin verilen en yüksek yolcu sayısı."
      : "Maximum number of passengers allowed in one booking.",
  };

  function getConfigurationLabel(key: SystemConfigurationKey): string {
    switch (key) {
      case "session.timeout_minutes":
        return text.timeoutLabel;
      case "booking.hold_duration_minutes":
        return text.holdLabel;
      case "booking.max_passengers":
        return text.passengerLabel;
    }
  }

  function getConfigurationDescription(
    key: SystemConfigurationKey,
  ): string {
    switch (key) {
      case "session.timeout_minutes":
        return text.timeoutDescription;
      case "booking.hold_duration_minutes":
        return text.holdDescription;
      case "booking.max_passengers":
        return text.passengerDescription;
    }
  }

  function formatValue(
    key: SystemConfigurationKey,
    value: number,
  ): string {
    if (key === "booking.max_passengers") {
      return `${value} ${text.passengers}`;
    }

    return `${value} ${text.minutes}`;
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

  useEffect(() => {
    let isActive = true;

    getAdminSystemConfigurations()
      .then((result) => {
        if (!isActive) return;

        setConfigurations(result.configurations);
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
  }, [configurationReload, text.loadError]);

  useEffect(() => {
    let isActive = true;


    getAdminSystemConfigurationHistory({
      page: historyPage,
      pageSize: PAGE_SIZE,
      key: historyFilter || undefined,
    })
      .then((result) => {
        if (!isActive) return;

        setHistory(result.history);
        setHistoryTotal(result.pagination.total);
        setHistoryTotalPages(result.pagination.totalPages);
        setHistoryError("");
      })
      .catch((error: unknown) => {
        if (!isActive) return;

        setHistoryError(
          error instanceof Error
            ? error.message
            : text.historyLoadError,
        );
      })
      .finally(() => {
        if (isActive) {
          setHistoryLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [historyPage, historyFilter, historyReload, text.historyLoadError]);

  function handleRefresh() {
    setLoadError("");
    setHistoryError("");
    setLoading(true);
    setHistoryLoading(true);
    setConfigurationReload((current) => current + 1);
    setHistoryReload((current) => current + 1);
  }

  function handleStartEditing(
    configuration: AdminSystemConfiguration,
  ) {
    setEditingKey(configuration.key);
    setEditValue(String(configuration.value));
    setFormError("");
    setUpdateError("");
    setSuccessMessage("");
  }

  function handleCancelEditing() {
    setEditingKey(null);
    setEditValue("");
    setFormError("");
  }

  function handleReviewChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingKey) return;

    const configuration = configurations.find(
      (item) => item.key === editingKey,
    );

    if (!configuration) return;

    const parsedValue = Number(editValue.trim());

    if (
      editValue.trim() === "" ||
      !Number.isSafeInteger(parsedValue) ||
      parsedValue < configuration.min ||
      parsedValue > configuration.max
    ) {
      setFormError(text.invalidValue);
      return;
    }

    setFormError("");
    setUpdateError("");
    setPendingKey(editingKey);
  }

  async function handleConfirmUpdate() {
    if (!pendingKey) return;

    const configuration = configurations.find(
      (item) => item.key === pendingKey,
    );

    if (!configuration) return;

    const newValue = Number(editValue.trim());

    setSaving(true);
    setUpdateError("");
    setSuccessMessage("");

    try {
      const result = await updateAdminSystemConfiguration(
        pendingKey,
        newValue,
      );

      setConfigurations((current) =>
        current.map((item) =>
          item.key === pendingKey
            ? {
                ...item,
                value: result.configuration.value,
                updatedAt: result.configuration.updatedAt,
              }
            : item,
        ),
      );

      setEditingKey(null);
      setPendingKey(null);
      setEditValue("");
      setFormError("");

      setSuccessMessage(
        result.configuration.changed
          ? text.updateSuccess
          : text.noChanges,
      );

setHistoryLoading(true);
setHistoryPage(1);
setHistoryReload((current) => current + 1);
    } catch (error) {
      setUpdateError(
        error instanceof Error
          ? error.message
          : text.loadError,
      );
    } finally {
      setSaving(false);
    }
  }

function handleHistoryFilterChange(value: string) {
  setHistoryLoading(true);
  setHistoryFilter(value as SystemConfigurationKey | "");
  setHistoryPage(1);
}

  function handlePageChange(nextPage: number) {
    if (
      nextPage < 1 ||
      nextPage > historyTotalPages ||
      historyLoading
    ) {
      return;
    }
setHistoryLoading(true);

    setHistoryPage(nextPage);
  }

  function renderConfigurationCard(
    configuration: AdminSystemConfiguration,
  ) {
    const isEditing = editingKey === configuration.key;
    const isSaving = saving && pendingKey === configuration.key;

    return (
      <article
        className="system-configuration-card"
        key={configuration.key}
      >
        <div className="system-configuration-card-header">
          <div>
            <span className="system-configuration-key">
              {configuration.key}
            </span>
            <h3>{getConfigurationLabel(configuration.key)}</h3>
            <p>{getConfigurationDescription(configuration.key)}</p>
          </div>

          <span className="system-configuration-type">
            INTEGER
          </span>
        </div>

        <div className="system-configuration-value">
          <span>{text.currentValue}</span>
          <strong>
            {formatValue(configuration.key, configuration.value)}
          </strong>
        </div>

        <div className="system-configuration-meta">
          <div>
            <span>{text.allowedRange}</span>
            <strong>
              {configuration.min} – {configuration.max}
              {configuration.key === "booking.max_passengers"
                ? ` ${text.passengers}`
                : ` ${text.minutes}`}
            </strong>
          </div>

          <div>
            <span>{text.lastUpdated}</span>
            <strong>{formatDate(configuration.updatedAt)}</strong>
          </div>
        </div>

        {isEditing ? (
          <form
            className="system-configuration-edit-form"
            onSubmit={handleReviewChange}
          >
            <label htmlFor={`configuration-${configuration.key}`}>
              {text.newValue}
            </label>

            <input
              id={`configuration-${configuration.key}`}
              type="number"
              min={configuration.min}
              max={configuration.max}
              step={1}
              required
              value={editValue}
              onChange={(event) => setEditValue(event.target.value)}
              disabled={saving}
            />

            {formError && (
              <p className="system-configuration-field-error" role="alert">
                {formError}
              </p>
            )}

            <div className="system-configuration-edit-actions">
              <button
                type="button"
                className="system-configuration-secondary-button"
                onClick={handleCancelEditing}
                disabled={saving}
              >
                {text.cancel}
              </button>

              <button
                type="submit"
                className="system-configuration-primary-button"
                disabled={saving}
              >
                <i className="fa-solid fa-check" />
                {text.save}
              </button>
            </div>
          </form>
        ) : (
          <div className="system-configuration-card-actions">
            <button
              type="button"
              className="system-configuration-primary-button"
              onClick={() => handleStartEditing(configuration)}
            >
              <i className="fa-solid fa-pen" />
              {text.edit}
            </button>
          </div>
        )}

        {isSaving && (
          <span className="system-configuration-saving">
            {text.saving}
          </span>
        )}
      </article>
    );
  }

  return (
    <div className="system-configuration">
      <div className="system-configuration-heading">
        <div>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>

        <button
          type="button"
          className="system-configuration-refresh"
          onClick={handleRefresh}
          disabled={loading || historyLoading || saving}
        >
          <i className="fa-solid fa-rotate" />
          {text.refresh}
        </button>
      </div>

      {loadError && (
        <div
          className="system-configuration-notice error"
          role="alert"
        >
          <i className="fa-solid fa-circle-exclamation" />
          <span>{loadError || text.loadError}</span>
        </div>
      )}

      {updateError && (
        <div
          className="system-configuration-notice error"
          role="alert"
        >
          <i className="fa-solid fa-circle-exclamation" />
          <span>{updateError}</span>
        </div>
      )}

      {successMessage && (
        <div
          className="system-configuration-notice success"
          role="status"
        >
          <i className="fa-solid fa-circle-check" />
          <span>{successMessage}</span>
        </div>
      )}

      <section className="system-configuration-section">
        <div className="system-configuration-section-heading">
          <div>
            <h2>
              <i className="fa-solid fa-shield-halved" />
              {text.security}
            </h2>
          </div>
        </div>

        {loading ? (
          <div className="system-configuration-loading">
            <i className="fa-solid fa-spinner fa-spin" />
            {" "}{text.loading}
          </div>
        ) : (
          <div className="system-configuration-grid">
            {configurations
              .filter((item) => item.category === "security")
              .map(renderConfigurationCard)}
          </div>
        )}
      </section>

      <section className="system-configuration-section">
        <div className="system-configuration-section-heading">
          <div>
            <h2>
              <i className="fa-solid fa-ticket" />
              {text.booking}
            </h2>
          </div>
        </div>

        {loading ? (
          <div className="system-configuration-loading">
            <i className="fa-solid fa-spinner fa-spin" />
            {" "}{text.loading}
          </div>
        ) : (
          <div className="system-configuration-grid">
            {configurations
              .filter((item) => item.category === "booking")
              .map(renderConfigurationCard)}
          </div>
        )}
      </section>

      <section className="system-configuration-history-card">
        <div className="system-configuration-history-heading">
          <div>
            <h2>{text.historyTitle}</h2>
            <p>{text.historyDescription}</p>
          </div>

          <span className="system-configuration-history-count">
            {historyTotal.toLocaleString(tr ? "tr-TR" : "en-US")}{" "}
            {text.records}
          </span>
        </div>

        <div className="system-configuration-history-filter">
          <label htmlFor="configuration-history-filter">
            {text.setting}
          </label>

          <select
            id="configuration-history-filter"
            value={historyFilter}
            onChange={(event) =>
              handleHistoryFilterChange(event.target.value)
            }
          >
            <option value="">{text.allConfigurations}</option>

            {CONFIGURATION_KEYS.map((key) => (
              <option key={key} value={key}>
                {getConfigurationLabel(key)}
              </option>
            ))}
          </select>
        </div>

        {historyError && (
          <div
            className="system-configuration-notice error"
            role="alert"
          >
            {historyError}
          </div>
        )}

        <div className="system-configuration-table-wrapper">
          <table className="system-configuration-table">
            <thead>
              <tr>
                <th>{text.date}</th>
                <th>{text.setting}</th>
                <th>{text.oldValue}</th>
                <th>{text.newValueColumn}</th>
                <th>{text.actor}</th>
              </tr>
            </thead>

            <tbody>
              {historyLoading ? (
                <tr>
                  <td colSpan={5} className="system-configuration-empty">
                    <i className="fa-solid fa-spinner fa-spin" />
                    {" "}{text.loadingHistory}
                  </td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="system-configuration-empty">
                    {text.emptyHistory}
                  </td>
                </tr>
              ) : (
                history.map((entry) => (
                  <tr key={entry.id}>
                    <td className="system-configuration-date">
                      {formatDate(entry.createdAt)}
                    </td>

                    <td>
                      <div className="system-configuration-history-key">
                        <strong>
                          {getConfigurationLabel(entry.configurationKey)}
                        </strong>
                        <span>{entry.configurationKey}</span>
                      </div>
                    </td>

                    <td>
                      {entry.oldValue === null
                        ? text.initialValue
                        : formatValue(
                            entry.configurationKey,
                            entry.oldValue,
                          )}
                    </td>

                    <td>
                      <strong className="system-configuration-new-value">
                        {formatValue(
                          entry.configurationKey,
                          entry.newValue,
                        )}
                      </strong>
                    </td>

                    <td className="system-configuration-actor">
                      {entry.actorEmail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="system-configuration-pagination">
          <span>
            {text.page} {historyPage} {text.of}{" "}
            {Math.max(1, historyTotalPages)}
          </span>

          <div>
            <button
              type="button"
              onClick={() => handlePageChange(historyPage - 1)}
              disabled={historyLoading || historyPage <= 1}
            >
              {text.previous}
            </button>

            <button
              type="button"
              onClick={() => handlePageChange(historyPage + 1)}
              disabled={
                historyLoading ||
                historyTotalPages === 0 ||
                historyPage >= historyTotalPages
              }
            >
              {text.next}
            </button>
          </div>
        </div>
      </section>

      {pendingKey && (
        <div className="system-configuration-modal-backdrop">
          <section
            className="system-configuration-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="configuration-confirm-title"
          >
            <div className="system-configuration-modal-header">
              <div className="system-configuration-modal-icon">
                <i className="fa-solid fa-sliders" />
              </div>

              <button
                type="button"
                className="system-configuration-modal-close"
                onClick={() => setPendingKey(null)}
                disabled={saving}
                aria-label={text.cancel}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <h2 id="configuration-confirm-title">
              {text.confirmTitle}
            </h2>

            <p>{text.confirmDescription}</p>

            <div className="system-configuration-confirm-details">
              <span>{getConfigurationLabel(pendingKey)}</span>

              <strong>
                {formatValue(
                  pendingKey,
                  configurations.find((item) => item.key === pendingKey)
                    ?.value ?? 0,
                )}
                {" "}
                <i className="fa-solid fa-arrow-right" />
                {" "}
                {formatValue(pendingKey, Number(editValue))}
              </strong>

              <small>{pendingKey}</small>
            </div>

            <div className="system-configuration-modal-actions">
              <button
                type="button"
                className="system-configuration-secondary-button"
                onClick={() => setPendingKey(null)}
                disabled={saving}
              >
                {text.cancel}
              </button>

              <button
                type="button"
                className="system-configuration-primary-button"
                onClick={() => void handleConfirmUpdate()}
                disabled={saving}
              >
                {saving ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin" />
                    {text.saving}
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-check" />
                    {text.confirm}
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default SystemConfigurationPage;