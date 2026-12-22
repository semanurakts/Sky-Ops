import { useEffect, useState } from "react";

import { useAuth } from "../auth/useAuth";

import FlightSearchForm from "./components/FlightSearchForm";
import FlightResults from "./components/FlightResults";
import PassengerBookingFlow from "./components/PassengerBookingFlow";
import PassengerBookingsView from "./components/PassengerBookingsView";
import PassengerDetailsForm from "./components/PassengerDetailsForm";

import {
  getPassengerOptions,
  searchPassengerFlights,
} from "./passenger.api";

import type {
  PassengerAirportOption,
  PassengerFlight,
  PassengerFare,
  PassengerFlightSeat,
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

const [selectedFlight, setSelectedFlight] =
  useState<PassengerFlight | null>(null);

const [selectedFare, setSelectedFare] =
  useState<PassengerFare | null>(null);

const [selectedSeat, setSelectedSeat] =
  useState<PassengerFlightSeat | null>(null);

  const [showBookings, setShowBookings] = useState(
  () => window.location.hash === "#my-tickets",
);

useEffect(() => {
  const syncViewWithUrl = () => {
    setShowBookings(window.location.hash === "#my-tickets");
  };

  window.addEventListener("hashchange", syncViewWithUrl);

  return () => {
    window.removeEventListener("hashchange", syncViewWithUrl);
  };
}, []);

  const [pageError, setPageError] = useState("");
  const [pageNotice, setPageNotice] = useState("");

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const tr = language === "tr";
  const passengerName = user?.email?.split("@")[0] || "Yolcu";

useEffect(() => {
  localStorage.setItem("skyops-language", language);
  document.documentElement.lang = language;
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
    setSelectedFlight(null);
    setSelectedFare(null);
    setSelectedSeat(null);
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
              onClick={() => {
  setIsAccountMenuOpen(false);
  window.location.hash = "my-tickets";
  setPageNotice("");
  setPageError("");
}}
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

            {showBookings ? (
<PassengerBookingsView
  language={language}
  onBack={() => {
    window.location.hash = "";
  }}
/>
      ) : (
        <>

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

{results && searchParams && !selectedFlight && (
  <FlightResults
    results={results}
    language={language}
    isRoundTrip={Boolean(searchParams.returnDate)}
    onSelectFlight={(flight) => {
      setSelectedFlight(flight);
      setSelectedFare(null);
      setSelectedSeat(null);
      setPageNotice("");
    }}
  />
)}

{selectedFlight && (
  <>
    <div
      style={{
        display: selectedFare && selectedSeat ? "none" : "block",
      }}
    >
      <PassengerBookingFlow
        flight={selectedFlight}
        language={language}
        onBack={() => {
          setSelectedFlight(null);
          setSelectedFare(null);
          setSelectedSeat(null);
        }}
        onContinue={({ fare, seat }) => {
          setSelectedFare(fare);
          setSelectedSeat(seat);
        }}
      />
    </div>

    {selectedFare && selectedSeat && (
      <PassengerDetailsForm
        flight={selectedFlight}
        fare={selectedFare}
        seat={selectedSeat}
        language={language}
        onBack={() => {
          setSelectedFare(null);
          setSelectedSeat(null);
        }}
      />
    )}
  </>
)}
                  </div>
      </div>
        </>
      )}
      {showLogoutModal && (
        <div
          className="modal fade show d-block"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="logoutModalLabel"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
        >
          <div className="modal-dialog modal-dialog-centered" role="document">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title" id="logoutModalLabel">
                  {tr ? "Çıkış yapmak istiyor musun?" : "Are you sure you want to log out?"}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  aria-label={tr ? "Kapat" : "Close"}
                  onClick={() => setShowLogoutModal(false)}
                />
              </div>

              <div className="modal-body">
                {tr
                  ? "Oturumundan çıkış yapmak istediğine emin misin?"
                  : "Are you sure you want to end your session?"}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowLogoutModal(false)}
                >
                  {tr ? "Vazgeç" : "Cancel"}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => void handleLogout()}
                >
                  {tr ? "Çıkış Yap" : "Log Out"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PassengerHomePage;
