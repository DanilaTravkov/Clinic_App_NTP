import { Navigate, NavLink } from "react-router-dom";
import { useCrm } from "@/app/providers/CrmContext";
import { LoginCard } from "@/features/auth/ui/LoginCard";

export function LoginPage() {
  const { isAuthenticated, sessionHydrated, status, setAuth, setStatus } = useCrm();

  if (!sessionHydrated) {
    return (
      <div className="mx-auto mt-12 max-w-3xl p-4 md:p-8">
        <div className="rounded-lg border border-border bg-card p-6 shadow-panel">
          <h2 className="text-lg font-semibold">Checking your session</h2>
          <p className="mt-2 text-sm text-mutedForeground">Please wait...</p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="mx-auto mt-12 max-w-3xl p-4 md:p-8">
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
      <div className="grid gap-4 md:grid-cols-2">
        <LoginCard onStatus={setStatus} onAuth={(role) => setAuth(role)} />
        <div className="rounded-lg border border-border bg-card p-4 shadow-panel">
          <h3 className="font-semibold">Need an account?</h3>
          <p className="mt-2 text-sm text-mutedForeground">
            Patient accounts can self-register. Doctor/admin accounts require a role provision key.
          </p>
          <NavLink className="mt-3 inline-block text-sm font-semibold text-primary" to="/auth/register">
            Go to Register
          </NavLink>
        </div>
      </div>
    </div>
  );
}
