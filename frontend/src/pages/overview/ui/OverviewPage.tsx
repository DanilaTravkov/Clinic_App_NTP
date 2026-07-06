import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCrm } from "@/app/providers/CrmContext";
import { getSession } from "@/lib/api";
import { formatError } from "@/shared/lib/errors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function OverviewPage() {
  const { role, isAuthenticated, lastPatientId, appointmentId, invoicePatientId, setStatus } = useCrm();
  const meQuery = useQuery({
    queryKey: ["me", isAuthenticated],
    queryFn: getSession,
    enabled: isAuthenticated,
  });

  useEffect(() => {
    if (meQuery.error) {
      setStatus(formatError(meQuery.error), "error");
    }
  }, [meQuery.error, setStatus]);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>My Account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Email: {meQuery.data?.email ?? "-"}</p>
          <p>Role: {meQuery.data?.role ?? role}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Patient selected: {lastPatientId ? "yes" : "no"}</p>
          <p>Appointment selected: {appointmentId ? "yes" : "no"}</p>
          <p>Invoice list filter: {invoicePatientId ? "patient selected" : "none"}</p>
        </CardContent>
      </Card>
    </div>
  );
}
