import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { UserRole } from "@/entities/session/model/types";
import { getSession } from "@/lib/api";

export type StatusKind = "info" | "success" | "error";

type CrmContextValue = {
  isAuthenticated: boolean;
  sessionHydrated: boolean;
  role: UserRole;
  status: { message: string; kind: StatusKind };
  lastPatientId: string;
  lookupPatientId: string;
  invoicePatientId: string;
  appointmentId: string;
  setAuth: (role: UserRole) => void;
  clearAuth: () => void;
  setStatus: (value: string, kind?: StatusKind) => void;
  setLastPatientId: (value: string) => void;
  setLookupPatientId: (value: string) => void;
  setInvoicePatientId: (value: string) => void;
  setAppointmentId: (value: string) => void;
};

const CrmContext = createContext<CrmContextValue | null>(null);

export function CrmProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [role, setRole] = useState<UserRole>("unknown");
  const [status, setStatusState] = useState<{ message: string; kind: StatusKind }>({
    message: "",
    kind: "info",
  });
  const [lastPatientId, setLastPatientId] = useState("");
  const [lookupPatientId, setLookupPatientId] = useState("");
  const [invoicePatientId, setInvoicePatientId] = useState("");
  const [appointmentId, setAppointmentId] = useState("");

  useEffect(() => {
    let mounted = true;

    getSession()
      .then((session) => {
        if (!mounted) return;
        if (session.authenticated && session.role) {
          setIsAuthenticated(true);
          setRole(session.role);
        } else {
          setIsAuthenticated(false);
          setRole("unknown");
        }
      })
      .catch(() => {
        if (!mounted) return;
        setIsAuthenticated(false);
        setRole("unknown");
      })
      .finally(() => {
        if (!mounted) return;
        setSessionHydrated(true);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const setStatus = useCallback((value: string, kind: StatusKind = "info") => {
    setStatusState((prev) => {
      if (prev.message === value && prev.kind === kind) {
        return prev;
      }
      return { message: value, kind };
    });
  }, []);

  const value = useMemo<CrmContextValue>(
    () => ({
      isAuthenticated,
      sessionHydrated,
      role,
      status,
      lastPatientId,
      lookupPatientId,
      invoicePatientId,
      appointmentId,
      setAuth: (nextRole) => {
        setIsAuthenticated(true);
        setRole(nextRole);
      },
      clearAuth: () => {
        setIsAuthenticated(false);
        setRole("unknown");
      },
      setStatus,
      setLastPatientId,
      setLookupPatientId,
      setInvoicePatientId,
      setAppointmentId,
    }),
    [
      isAuthenticated,
      sessionHydrated,
      role,
      status,
      lastPatientId,
      lookupPatientId,
      invoicePatientId,
      appointmentId,
      setStatus,
    ]
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm() {
  const context = useContext(CrmContext);
  if (!context) {
    throw new Error("useCrm must be used within CrmProvider");
  }
  return context;
}
