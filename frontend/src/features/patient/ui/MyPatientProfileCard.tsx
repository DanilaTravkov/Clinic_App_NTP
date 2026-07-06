import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyPatient } from "@/lib/api";
import { formatError } from "@/shared/lib/errors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type MyPatientProfileCardProps = {
  enabled: boolean;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
  onPatientId?: (id: string) => void;
};

export function MyPatientProfileCard({ enabled, onStatus, onPatientId }: MyPatientProfileCardProps) {
  const lastErrorMessageRef = useRef("");
  const query = useQuery({
    queryKey: ["my-patient", enabled],
    queryFn: getMyPatient,
    enabled,
    retry: false,
  });

  useEffect(() => {
    if (query.data?.id) {
      onPatientId?.(query.data.id);
    }
  }, [onPatientId, query.data?.id]);

  useEffect(() => {
    if (!query.error) return;
    const msg = formatError(query.error);
    if (msg === lastErrorMessageRef.current) return;
    lastErrorMessageRef.current = msg;
    onStatus(msg, "error");
  }, [query.error, onStatus]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>My Patient Profile</CardTitle>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <p className="text-sm text-mutedForeground">Loading your profile...</p>
        ) : query.data ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-xs text-mutedForeground">Full name</p>
              <p className="text-sm font-medium">{`${query.data.first_name} ${query.data.last_name}`}</p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-xs text-mutedForeground">Date of birth</p>
              <p className="text-sm font-medium">{query.data.date_of_birth}</p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-xs text-mutedForeground">Phone</p>
              <p className="text-sm font-medium">{query.data.phone || "Not provided"}</p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-xs text-mutedForeground">Email</p>
              <p className="text-sm font-medium">{query.data.email}</p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3 sm:col-span-2">
              <p className="text-xs text-mutedForeground">Insurance number</p>
              <p className="text-sm font-medium">{query.data.insurance_number}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-mutedForeground">We could not load your profile right now.</p>
        )}
      </CardContent>
    </Card>
  );
}
