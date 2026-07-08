import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/app/providers/CrmContext";
import { logout } from "@/lib/api";

export function CrmLayout() {
  const { isAuthenticated, sessionHydrated, role, status, clearAuth, setStatus } = useCrm();
  const location = useLocation();
  const canWrite = role === "doctor" || role === "admin";
  const canAccessAdmin = role === "admin";
  const navItems = [
    { to: "/", label: "Overview" },
    { to: "/patients", label: role === "patient" ? "My Profile" : "Patients" },
    { to: "/medical", label: role === "patient" ? "Book Visit" : "Medical" },
    { to: "/billing", label: role === "patient" ? "My Billing" : "Billing" },
    ...(canAccessAdmin ? [{ to: "/admin", label: "Admin" }] : []),
  ];

  if (!sessionHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-center shadow-panel">
          <h2 className="text-lg font-semibold">Preparing your workspace</h2>
          <p className="mt-2 text-sm text-mutedForeground">Loading your session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated && !location.pathname.startsWith("/auth")) {
    return <Navigate to="/auth/login" replace />;
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-8">
          <div>
            <h1 className="text-xl font-bold">NTP Medical CRM</h1>
          </div>
          <div className="flex items-center gap-2">
            <Badge>{canWrite ? "Write Access" : "Read Access"}</Badge>
            {isAuthenticated ? (
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await logout();
                  } catch {
                  }
                  clearAuth();
                  setStatus("Logged out.", "success");
                }}
              >
                Logout
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-4 p-4 md:grid-cols-[220px_1fr] md:p-8">
        <aside className="rounded-lg border border-border bg-card p-3 shadow-panel">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `rounded-md px-3 py-2 text-sm ${isActive ? "bg-primary text-primaryForeground" : "hover:bg-muted"}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          {status.message ? <p className="mt-4 text-xs text-mutedForeground">{status.message}</p> : null}
        </aside>

        <main>
          {status.message ? (
            <div
              className={`mb-4 rounded-md border px-3 py-2 text-sm ${
                status.kind === "error"
                  ? "border-red-300 bg-red-50 text-red-700"
                  : status.kind === "success"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                    : "border-border bg-card text-foreground"
              }`}
            >
              {status.message}
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
