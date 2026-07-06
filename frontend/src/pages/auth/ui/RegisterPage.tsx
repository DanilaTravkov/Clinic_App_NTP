import { useState } from "react";
import { Navigate, NavLink } from "react-router-dom";
import { useCrm } from "@/app/providers/CrmContext";
import { ProvisionKeyCard } from "@/features/auth/ui/ProvisionKeyCard";
import { RegisterCard } from "@/features/auth/ui/RegisterCard";

export function RegisterPage() {
  const { isAuthenticated, sessionHydrated, status, setStatus } = useCrm();
  const [selectedRole, setSelectedRole] = useState<"patient" | "doctor" | "admin">("patient");
  const needsProvisionKey = selectedRole === "doctor" || selectedRole === "admin";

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
    <div className="mx-auto mt-12 max-w-4xl p-4 md:p-8">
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
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-semibold">Register</h2>
        <NavLink className="text-sm font-semibold text-primary" to="/auth/login">
          Back to Login
        </NavLink>
      </div>
      <div className={`grid gap-4 ${needsProvisionKey ? "md:grid-cols-2" : ""}`}>
        <RegisterCard onStatus={setStatus} onRoleChange={setSelectedRole} />
        {needsProvisionKey ? <ProvisionKeyCard onStatus={setStatus} /> : null}
      </div>
    </div>
  );
}
