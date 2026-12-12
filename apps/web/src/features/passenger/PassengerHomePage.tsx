import { useEffect, useState } from "react";

import { useAuth } from "../auth/useAuth";

import FlightSearchForm from "./components/FlightSearchForm";
import FlightResults from "./components/FlightResults";

import {
  getPassengerOptions,
  searchPassengerFlights,
} from "./passenger.api";

import type {
  PassengerAirportOption,
  PassengerFlightSearchParams,
  PassengerFlightSearchResponse,
} from "./passenger.types";

import "./PassengerHomePage.css";

type PassengerLanguage = "tr" | "en";

function PassengerHomePage() {
  const { user, logout } = useAuth();

  const [language, setLanguage] = useState<PassengerLanguage>(() => {
    return localStorage.getItem("skyops-language") === "en" ? "en" : "tr";
  });

  const [airports, setAirports] = useState<PassengerAirportOption[]>([]);
  const [isLoadingAirports, setIsLoadingAirports] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [results, setResults] =
    useState<PassengerFlightSearchResponse | null>(null);

  const [searchParams, setSearchParams] =
    useState<PassengerFlightSearchParams | null>(null);

  const [pageError, setPageError] = useState("");
  const [pageNotice, setPageNotice] = useState("");

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const tr = language === "tr";
  const passengerName = user?.email?.split("@")[0] || "Yolcu";

  useEffect(() => {
    localStorage.setItem("skyops-language", language);
  }, [language]);

  useEffect(() => {
    let isMounted = true;

    void getPassengerOptions()
      .then((response) => {
        if (isMounted) {
          setAirports(response.airports);
        }
      })
      .catch((error: unknown) => {
        if (isMounted) {
          setPageError(
            error instanceof Error
              ? error.message
              : "Havalimanı bilgileri yüklenemedi.",
          );
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoadingAirports(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleSearch(
    params: PassengerFlightSearchParams,
  ): Promise<void> {
    setIsSearching(true);
    setPageError("");
    setPageNotice("");
    setResults(null);
    setSearchParams(params);

    try {
      const response = await searchPassengerFlights(params);
      setResults(response);
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Uçuş araması başarısız.",
      );
    } finally {
      setIsSearching(false);
    }
  }

  async function handleLogout(): Promise<void> {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    setPageError("");

    try {
      await logout();
      window.location.assign("/");
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Çıkış yapılamadı.",
      );
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  }

  function showPendingFeature(feature: string) {
    setIsAccountMenuOpen(false);
    setPageNotice(
      tr
        ? `${feature} ekranı henüz yeni sisteme aktarılmadı.`
        : `${feature} has not been migrated to the new system yet.`,
    );
  }

  return (
    <div className="passenger-app">
      {/* ORIGINAL PASSENGER NAVBAR */}
      <nav className="passenger-navbar">
        <div className="container d-flex justify-content-between align-items-center position-relative">
          <a href="/passenger" className="brand-logo">
            <i className="fas fa-plane" aria-hidden="true" />
            {" "}SkyOps
          </a>

          <div className="d-flex align-items-center passenger-navbar-actions">
            <button
              type="button"
              className="btn btn-outline-primary rounded-pill fw-semibold px-3 me-3"
              onClick={() => showPendingFeature("Biletlerim")}
            >
              <i className="fas fa-ticket-alt me-1" aria-hidden="true" />
              <span>{tr ? "Biletlerim" : "My Tickets"}</span>
            </button>

            <div className="d-flex align-items-center gap-2">
              <div
                className="dropdown"
                onBlur={(event) => {
                  if (
                    !event.currentTarget.contains(
                      event.relatedTarget as Node | null,
                    )
                  ) {
                    setIsAccountMenuOpen(false);
                  }
                }}
              >
                <button
                  className="btn btn-light rounded-pill dropdown-toggle fw-bold border shadow-sm px-3"
                  type="button"
                  aria-expanded={isAccountMenuOpen}
                  onClick={() =>
                    setIsAccountMenuOpen((current) => !current)
                  }
                >
                  <i
                    className="fas fa-user-circle text-primary me-1 fs-5 align-middle"
                    aria-hidden="true"
                  />
                  <span>{passengerName}</span>
                </button>

                <ul
                  className={`dropdown-menu dropdown-menu-end shadow-lg border-0 mt-2 ${
                    isAccountMenuOpen ? "show" : ""
                  }`}
                  style={{
                    borderRadius: "12px",
                    display: isAccountMenuOpen ? "block" : "none",
                  }}
                >
                  <li>
                    <h6 className="dropdown-header text-muted">
                      {tr ? "Hesabım" : "My Account"}
                    </h6>
                  </li>

                  <li>
                    <button
                      type="button"
                      className="dropdown-item fw-medium py-2"
                      onClick={() => showPendingFeature("Profil")}
                    >
                      <i className="fas fa-user-edit me-2 text-secondary" />
                      {tr ? "Profili Düzenle" : "Edit Profile"}
                    </button>
                  </li>

                  <li>
                    <button
                      type="button"
                      className="dropdown-item fw-medium py-2"
                      onClick={() => showPendingFeature("Ayarlar")}
                    >
                      <i className="fas fa-cog me-2 text-secondary" />
                      {tr ? "Ayarlar" : "Settings"}
                    </button>
                  </li>

                  <li>
                    <hr className="dropdown-divider" />
                  </li>

                  <li>
                    <button
                      type="button"
                      className="dropdown-item fw-bold text-danger py-2"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        setShowLogoutModal(true);
                      }}
                    >
                      <i className="fas fa-sign-out-alt me-2" />
                      {tr ? "Çıkış Yap" : "Log Out"}
                    </button>
                  </li>
                </ul>
              </div>

              <div className="d-flex bg-white border rounded-pill shadow-sm passenger-language-toggle">
                <button
                  id="btnLangTR"
                  type="button"
                  className={`btn btn-sm rounded-pill px-2 fw-bold ${
                    tr ? "active" : ""
                  }`}
                  onClick={() => setLanguage("tr")}
                  aria-pressed={tr}
                >
                  TR
                </button>

                <button
                  id="btnLangEN"
                  type="button"
                  className={`btn btn-sm rounded-pill px-2 fw-bold ${
                    !tr ? "active" : ""
                  }`}
                  onClick={() => setLanguage("en")}
                  aria-pressed={!tr}
                >
                  EN
                </button>
              </div>
            </div>
          </div>
        </div>
      </nav>

      {/* ORIGINAL HERO SECTION */}
      <section className="hero-section">
        <div className="container">
          <h1 className="hero-title">
            {tr
              ? "Dünyayı Keşfetmeye Hazır Mısın?"
              : "Ready to Explore the World?"}
          </h1>

          <p className="hero-subtitle">
            {tr
              ? "Yüzlerce nokta, 3 farklı kabin sınıfı ve kusursuz yolculuk deneyimi."
              : "Hundreds of destinations, 3 cabin classes, and a flawless travel experience."}
          </p>
        </div>
      </section>

      {/* ORIGINAL SEARCH PANEL POSITION */}
      <div className="container">
        <div className="search-container">
          {isLoadingAirports ? (
            <div className="text-center py-3">
              <i className="fas fa-spinner fa-spin text-primary me-2" />
              {tr
                ? "Havalimanları yükleniyor..."
                : "Loading airports..."}
            </div>
          ) : airports.length > 0 ? (
            <FlightSearchForm
              airports={airports}
              language={language}
              isSearching={isSearching}
              onSearch={handleSearch}
            />
          ) : (
            <div className="alert alert-danger mb-0">
              {tr
                ? "Havalimanı bilgileri yüklenemedi."
                : "Airport information could not be loaded."}
            </div>
          )}
        </div>
      </div>

      {/* ORIGINAL FLIGHT RESULTS AREA */}
      <div className="container">
        <div id="flightResults">
          {pageError && (
            <div className="alert alert-danger" role="alert">
              <i className="fas fa-exclamation-circle me-2" />
              {pageError}
            </div>
          )}

          {pageNotice && (
            <div className="alert alert-info" role="status">
              {pageNotice}
            </div>
          )}

          {isSearching && (
            <div className="text-center py-5">
              <i className="fas fa-spinner fa-spin fa-2x text-primary" />
              <p className="mt-2 text-muted">
                {tr ? "Uçuşlar aranıyor..." : "Searching for flights..."}
              </p>
            </div>
          )}

          {results && searchParams && (
            <FlightResults
              results={results}
              language={language}
              isRoundTrip={Boolean(searchParams.returnDate)}
            />
          )}
        </div>
      </div>

      {/* ORIGINAL LOGOUT CONFIRMATION MODAL */}
      {showLogoutModal && (
        <div
          className="modal passenger-modal-backdrop show"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logoutModalTitle"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowLogoutModal(false);
            }
          }}
        >
          <div className="modal-dialog modal-dialog-centered modal-sm">
            <div
              className="modal-content border-0 shadow"
              style={{ borderRadius: "16px" }}
            >
              <div className="modal-body text-center p-4">
                <div className="mb-3">
                  <i className="fas fa-sign-out-alt fa-3x text-danger opacity-75" />
                </div>

                <h5
                  id="logoutModalTitle"
                  className="fw-bold mb-2 text-dark"
                >
                  {tr ? "Çıkış Yapılıyor" : "Logging Out"}
                </h5>

                <p className="text-muted mb-4">
                  {tr
                    ? "Hesabınızdan çıkış yapmak istediğinize emin misiniz?"
                    : "Are you sure you want to log out of your account?"}
                </p>

                <div className="d-flex justify-content-center gap-2">
                  <button
                    type="button"
                    className="btn btn-light fw-semibold px-4"
                    disabled={isLoggingOut}
                    onClick={() => setShowLogoutModal(false)}
                  >
                    {tr ? "İptal" : "Cancel"}
                  </button>

                  <button
                    type="button"
                    className="btn btn-danger fw-semibold px-4"
                    disabled={isLoggingOut}
                    onClick={() => void handleLogout()}
                  >
                    {isLoggingOut
                      ? "..."
                      : tr
                        ? "Çıkış Yap"
                        : "Log Out"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PassengerHomePage;
