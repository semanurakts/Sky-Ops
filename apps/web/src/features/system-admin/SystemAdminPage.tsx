import { useEffect, useState } from "react";
import { useAuth } from "../auth/useAuth";
import UserManagementPage from "./users/UserManagementPage";
import SessionManagementPage from "./sessions/SessionManagementPage";
import AuditLogsPage from "./audit-logs/AuditLogsPage";
import ApiMonitoringPage from "./api-monitoring/ApiMonitoringPage";
import DatabaseMonitoringPage from "./database-monitoring/DatabaseMonitoringPage";
import SystemLogsPage from "./SystemLogsPage";
import SystemConfigurationPage from "./SystemConfigurationPage";
import "./SystemAdminPage.css";

type SystemAdminLanguage = "tr" | "en";

type SystemAdminSection =
  | "overview"
  | "users"
  | "sessions"
  | "api"
  | "database"
  | "audit"
  | "logs"
  | "configuration";

interface NavigationItem {
  id: SystemAdminSection;
  icon: string;
  available: boolean;
  label: {
    tr: string;
    en: string;
  };
  description: {
    tr: string;
    en: string;
  };
}

const navigation: NavigationItem[] = [
  {
    id: "overview",
    icon: "fa-solid fa-house",
    available: true,
    label: {
      tr: "Genel Bakış",
      en: "Overview",
    },
    description: {
      tr: "Sistem yönetimi genel görünümü.",
      en: "System administration overview.",
    },
  },
  {
    id: "users",
    icon: "fa-solid fa-users-gear",
    available: true,
    label: {
      tr: "Kullanıcı Yönetimi",
      en: "User Management",
    },
    description: {
      tr: "Kullanıcı hesapları ve rollerin yönetimi.",
      en: "Manage user accounts and application roles.",
    },
  },
  {
    id: "sessions",
    icon: "fa-solid fa-shield-halved",
    available: true,
    label: {
      tr: "Oturum Yönetimi",
      en: "Session Management",
    },
    description: {
      tr: "Aktif kullanıcı oturumlarını görüntüleme ve yönetme.",
      en: "View and manage active user sessions.",
    },
  },
  {
    id: "api",
    icon: "fa-solid fa-server",
    available: true,
    label: {
      tr: "API İzleme",
      en: "API Monitoring",
    },
    description: {
      tr: "API servis durumlarını ve yanıt sürelerini izleme.",
      en: "Monitor API health and response times.",
    },
  },
  {
    id: "database",
    icon: "fa-solid fa-database",
    available: true,
    label: {
      tr: "Veritabanı",
      en: "Database Monitoring",
    },
    description: {
      tr: "Veritabanı bağlantısı ve migration durumları.",
      en: "Monitor database connectivity and migrations.",
    },
  },
  {
    id: "audit",
    icon: "fa-solid fa-clipboard-list",
    available: true,
    label: {
      tr: "Audit Logs",
      en: "Audit Logs",
    },
    description: {
      tr: "Kullanıcı ve sistem işlemlerinin kayıtları.",
      en: "Review user and system activity records.",
    },
  },
  {
    id: "logs",
    icon: "fa-solid fa-file-lines",
    available: true,
    label: {
      tr: "Sistem Logları",
      en: "System Logs",
    },
    description: {
      tr: "Backend olayları ve hata kayıtları.",
      en: "Review backend events and error logs.",
    },
  },
  {
    id: "configuration",
    icon: "fa-solid fa-sliders",
    available: true,
    label: {
      tr: "Yapılandırma",
      en: "Configuration",
    },
    description: {
      tr: "Güvenli sistem parametrelerinin yönetimi.",
      en: "Manage safe system configuration parameters.",
    },
  },
];

function SystemAdminPage() {
  const { user, logout } = useAuth();

  const [language, setLanguage] = useState<SystemAdminLanguage>(() => {
    return localStorage.getItem("skyOpsSystemAdminLang") === "en"
      ? "en"
      : "tr";
  });

  const [activeSection, setActiveSection] =
    useState<SystemAdminSection>(() => {
      const savedSection = localStorage.getItem(
        "skyOpsSystemAdminSection",
      );

      const savedNavigation = navigation.find(
        (item) =>
          item.id === savedSection &&
          item.available,
      );

      return savedNavigation?.id ?? "overview";
    });

  const tr = language === "tr";

  useEffect(() => {
    localStorage.setItem(
      "skyOpsSystemAdminSection",
      activeSection,
    );
  }, [activeSection]);

  useEffect(() => {
  document.documentElement.lang = language;
}, [language]);

  const activeNavigation = navigation.find(
    (item) => item.id === activeSection,
  );

  function handleLanguageChange() {
    const nextLanguage = language === "tr" ? "en" : "tr";

    setLanguage(nextLanguage);
    localStorage.setItem("skyOpsSystemAdminLang", nextLanguage);
  }

  async function handleLogout() {
    try {
      await logout();
      window.location.assign("/");
    } catch {
      window.alert(
        tr
          ? "Oturum kapatılamadı. Lütfen tekrar deneyin."
          : "Could not sign out. Please try again.",
      );
    }
  }

  return (
    <div className="system-admin-shell">
      <aside className="system-admin-sidebar">
        <div className="system-admin-brand">
          <div className="system-admin-brand-icon">
            <i className="fa-solid fa-plane-departure" />
          </div>

          <div>
            <strong>SkyOps</strong>
            <span>SYSTEM ADMINISTRATION</span>
          </div>
        </div>

        <div className="system-admin-sidebar-divider" />

        <div className="system-admin-sidebar-label">
          {tr ? "SİSTEM YÖNETİMİ" : "SYSTEM MANAGEMENT"}
        </div>

        <nav className="system-admin-navigation" aria-label="System administration navigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`system-admin-nav-item ${
                activeSection === item.id ? "active" : ""
              }`}
              disabled={!item.available}
              onClick={() => setActiveSection(item.id)}
              aria-current={
                activeSection === item.id ? "page" : undefined
              }
              title={!item.available ? (tr ? "Yakında" : "Coming soon") : undefined}
            >
              <i className={item.icon} />

              <span>{item.label[language]}</span>

              {!item.available && (
                <small className="system-admin-coming-soon">
                  {tr ? "Yakında" : "Soon"}
                </small>
              )}
            </button>
          ))}
        </nav>

        <div className="system-admin-sidebar-footer">
          <button
            type="button"
            className="system-admin-back-button"
            onClick={() => window.location.assign("/dashboard")}
          >
            <i className="fa-solid fa-arrow-left" />
            <span>
              {tr ? "Operasyon Paneli" : "Operations Dashboard"}
            </span>
          </button>

          <button
            type="button"
            className="system-admin-logout-button"
            onClick={() => void handleLogout()}
          >
            <i className="fa-solid fa-right-from-bracket" />
            <span>{tr ? "Çıkış Yap" : "Sign Out"}</span>
          </button>
        </div>
      </aside>

      <main className="system-admin-main">
        <header className="system-admin-topbar">
          <div className="system-admin-page-heading">
            <span>
              {tr ? "SİSTEM YÖNETİMİ" : "SYSTEM ADMINISTRATION"}
            </span>

            <h1>{activeNavigation?.label[language]}</h1>
          </div>

          <div className="system-admin-topbar-actions">
            <button
              type="button"
              className="system-admin-language-button"
              onClick={handleLanguageChange}
              aria-label={tr ? "Switch to English" : "Türkçe'ye geç"}
            >
              {language.toUpperCase()}
            </button>

            <div className="system-admin-user">
              <div className="system-admin-user-icon">
                <i className="fa-solid fa-user-shield" />
              </div>

              <div>
                <strong>{tr ? "Sistem Yöneticisi" : "System Administrator"}</strong>
                <span>{user?.email}</span>
              </div>
            </div>
          </div>
        </header>

        <div className="system-admin-content">
          {activeSection === "users" ? (
            <UserManagementPage language={language} />
          ) : activeSection === "sessions" ? (
            <SessionManagementPage language={language} />
          ) : activeSection === "api" ? (
            <ApiMonitoringPage language={language} />
          ) : activeSection === "database" ? (
            <DatabaseMonitoringPage language={language} />
          ) : activeSection === "audit" ? (
            <AuditLogsPage language={language} />
          ) : activeSection === "logs" ? (
            <SystemLogsPage language={language} />
          ) : activeSection === "configuration" ? (
            <SystemConfigurationPage language={language} />
          ) : (
            <>
              <section className="system-admin-welcome">
                <div>
                  <span className="system-admin-eyebrow">
                    {tr ? "YÖNETİM MERKEZİ" : "ADMINISTRATION CENTER"}
                  </span>

                  <h2>
                    {tr
                      ? "SkyOps Sistem Yönetimine Hoş Geldiniz"
                      : "Welcome to SkyOps System Administration"}
                  </h2>

                  <p>
                    {tr
                      ? "Sistem kullanıcılarını, erişim rollerini ve yönetim modüllerini bu panelden kontrol edebilirsiniz."
                      : "Manage system users, access roles and administration modules from this workspace."}
                  </p>
                </div>

                <div className="system-admin-welcome-icon">
                  <i className="fa-solid fa-shield-halved" />
                </div>
              </section>

              <div className="system-admin-section-heading">
                <div>
                  <h2>
                    {tr ? "Yönetim Modülleri" : "Administration Modules"}
                  </h2>

                  <p>
                    {tr
                      ? "Kullanılabilir ve planlanan sistem yönetimi modülleri."
                      : "Available and planned system administration modules."}
                  </p>
                </div>
              </div>

              <section className="system-admin-module-grid">
                {navigation
                  .filter((item) => item.id !== "overview")
                  .map((item) => (
                    <article
                      key={item.id}
                      className={`system-admin-module-card ${
                        item.available ? "available" : "planned"
                      }`}
                    >
                      <div className="system-admin-module-icon">
                        <i className={item.icon} />
                      </div>

                      <h3>{item.label[language]}</h3>

                      <p>{item.description[language]}</p>

                      <div className="system-admin-module-footer">
                        <span
                          className={
                            item.available
                              ? "system-admin-module-status available"
                              : "system-admin-module-status planned"
                          }
                        >
                          {item.available
                            ? tr
                              ? "Kullanılabilir"
                              : "Available"
                            : tr
                              ? "Planlandı"
                              : "Planned"}
                        </span>

                        <button
                          type="button"
                          disabled={!item.available}
                          onClick={() => setActiveSection(item.id)}
                        >
                          {item.available
                            ? tr
                              ? "Aç"
                              : "Open"
                            : tr
                              ? "Yakında"
                              : "Coming soon"}
                        </button>
                      </div>
                    </article>
                  ))}
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default SystemAdminPage;
