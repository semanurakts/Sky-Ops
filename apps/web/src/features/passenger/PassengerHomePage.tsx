
import { useState } from "react";
import { useAuth } from "../auth/useAuth";
import "./PassengerHomePage.css";

const CURRENT_YEAR = new Date().getFullYear();

function PassengerHomePage() {
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleLogout() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    setErrorMessage("");

    try {
      await logout();
      window.location.assign("/");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Logout failed.",
      );
      setIsLoggingOut(false);
    }
  }

  const emailInitial = (user?.email?.[0] ?? "P").toUpperCase();

  return (
    <div className="passenger-app">
      <header className="passenger-header">
        <a href="/passenger" className="passenger-brand">
          <span className="passenger-brand-icon">
            <i className="fa-solid fa-plane-departure" />
          </span>

          <span>
            <strong>SkyOps</strong>
            <small>PASSENGER PORTAL</small>
          </span>
        </a>

        <div className="passenger-header-account">
          <div className="passenger-avatar">
            {emailInitial}
          </div>

          <div className="passenger-account-details">
            <small>Signed in as</small>
            <strong>{user?.email}</strong>
          </div>

          <button
            type="button"
            className="passenger-logout-button"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
          >
            <i className="fa-solid fa-right-from-bracket" />
            <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </header>

      <main className="passenger-main">
        <section className="passenger-hero">
          <div className="passenger-hero-content">
            <span className="passenger-eyebrow">
              <i className="fa-solid fa-compass" />
              YOUR TRAVEL SPACE
            </span>

            <h1>
              Your next journey
              <br />
              starts here.
            </h1>

            <p>
              Welcome to SkyOps. Your passenger account is active.
              Your travel experience will be managed from this space.
            </p>

            <span className="passenger-active-badge">
              <span />
              Account active
            </span>
          </div>

          <div className="passenger-hero-art" aria-hidden="true">
            <div className="passenger-orbit orbit-one" />
            <div className="passenger-orbit orbit-two" />
            <div className="passenger-plane">
              <i className="fa-solid fa-plane" />
            </div>
            <span className="passenger-art-label">SKYOPS</span>
          </div>
        </section>

        <section className="passenger-section">
          <div className="passenger-section-heading">
            <div>
              <span className="passenger-section-eyebrow">
                PASSENGER SERVICES
              </span>
              <h2>Explore your travel</h2>
              <p>
                Your travel tools will be available here as the passenger
                portal is developed.
              </p>
            </div>
          </div>

          <div className="passenger-service-grid">
            <article className="passenger-service-card">
              <div className="passenger-service-icon">
                <i className="fa-solid fa-magnifying-glass" />
              </div>
              <span className="passenger-service-status">Coming soon</span>
              <h3>Search flights</h3>
              <p>
                Discover available flights and explore destinations.
              </p>
            </article>

            <article className="passenger-service-card">
              <div className="passenger-service-icon">
                <i className="fa-solid fa-ticket" />
              </div>
              <span className="passenger-service-status">Coming soon</span>
              <h3>My bookings</h3>
              <p>
                Review and manage your upcoming journeys.
              </p>
            </article>

            <article className="passenger-service-card">
              <div className="passenger-service-icon">
                <i className="fa-solid fa-plane-circle-check" />
              </div>
              <span className="passenger-service-status">Coming soon</span>
              <h3>My tickets</h3>
              <p>
                Access your tickets and boarding information.
              </p>
            </article>
          </div>
        </section>

        <section className="passenger-account-panel">
          <div className="passenger-account-panel-icon">
            <i className="fa-solid fa-shield-halved" />
          </div>

          <div>
            <span>YOUR ACCOUNT</span>
            <h2>Passenger account</h2>
            <p>{user?.email}</p>
          </div>

          <span className="passenger-role-label">
            PASSENGER
          </span>
        </section>

        {errorMessage && (
          <div className="passenger-error" role="alert">
            {errorMessage}
          </div>
        )}

        <footer className="passenger-footer">
          <span>© {CURRENT_YEAR} SkyOps</span>
          <span>Passenger Portal</span>
        </footer>
      </main>
    </div>
  );
}

export default PassengerHomePage;
