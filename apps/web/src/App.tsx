import LoginPage from "./features/auth/LoginPage";
import DashboardPage from "./features/dashboard/DashboardPage";
import PassengerHomePage from "./features/passenger/PassengerHomePage";
import { useAuth } from "./features/auth/useAuth";

function App() {
  const { user, isLoading } = useAuth();

  const currentPath = window.location.pathname.replace(/\/+$/, "");

  // Passenger portal
  if (currentPath === "/passenger") {
    if (isLoading) {
      return (
        <div
          role="status"
          aria-live="polite"
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            fontFamily: "Arial, sans-serif",
          }}
        >
          Checking your session...
        </div>
      );
    }

    if (!user || user.role !== "PASSENGER") {
      return <LoginPage />;
    }

    return <PassengerHomePage />;
  }

  // Operations dashboard
  if (currentPath === "/dashboard") {
    if (isLoading) {
      return (
        <div
          role="status"
          aria-live="polite"
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            fontFamily: "Arial, sans-serif",
          }}
        >
          Checking your session...
        </div>
      );
    }

    if (!user) {
      return <LoginPage />;
    }

    if (user.role !== "ADMIN" && user.role !== "STAFF") {
      return <LoginPage />;
    }

    return <DashboardPage />;
  }

  return <LoginPage />;
}

export default App;
