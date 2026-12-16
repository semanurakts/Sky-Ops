import LoginPage from "./features/auth/LoginPage";
import DashboardPage from "./features/dashboard/DashboardPage";
import PassengerHomePage from "./features/passenger/PassengerHomePage";
import { useAuth } from "./features/auth/useAuth";
import SystemAdminPage from "./features/system-admin/SystemAdminPage";

function SessionLoading() {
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

function App() {
  const { user, isLoading } = useAuth();

  const currentPath =
    window.location.pathname.replace(/\/+$/, "") || "/";

  const protectedPaths = [
    "/passenger",
    "/dashboard",
    "/system-admin",
  ];

  if (protectedPaths.includes(currentPath) && isLoading) {
    return <SessionLoading />;
  }

  // Passenger Portal
  if (currentPath === "/passenger") {
    if (!user || user.role !== "PASSENGER") {
      return <LoginPage />;
    }

    return <PassengerHomePage />;
  }

  // Operations Dashboard
  if (currentPath === "/dashboard") {
    const allowedDashboardRoles = [
      "SYSTEM_ADMIN",
      "OPERATIONS_ADMIN",
      "STAFF",
    ];

    if (!user || !allowedDashboardRoles.includes(user.role)) {
      return <LoginPage />;
    }

    return <DashboardPage />;
  }

  // System Administration
  if (currentPath === "/system-admin") {
    if (!user || user.role !== "SYSTEM_ADMIN") {
      return <LoginPage />;
    }

return <SystemAdminPage />;  }

  return <LoginPage />;
}

export default App;
