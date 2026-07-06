import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { createPatient, listPatients } from "@/lib/api";
import { formatPatientLabel } from "@/lib/formats";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const patientSchema = z.object({
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  date_of_birth: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email(),
  insurance_number: z.string().min(1),
});

type PatientValues = z.infer<typeof patientSchema>;

type PatientsCardProps = {
  isAuthenticated: boolean;
  canWrite: boolean;
  lookupPatientId: string;
  lastPatientId: string;
  setLookupPatientId: (value: string) => void;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
  onPatientCreated: (patientId: string) => void;
};

export function PatientsCard({
  isAuthenticated,
  canWrite,
  lookupPatientId,
  lastPatientId,
  setLookupPatientId,
  onStatus,
  onPatientCreated,
}: PatientsCardProps) {
  const queryClient = useQueryClient();
  const patientForm = useForm<PatientValues>({
    resolver: zodResolver(patientSchema),
    defaultValues: {
      first_name: "John",
      last_name: "Doe",
      date_of_birth: "1990-01-01",
      phone: "+12025550123",
      email: "",
      insurance_number: "INS-12345",
    },
  });

  const createPatientMutation = useMutation({
    mutationFn: (payload: PatientValues) => createPatient(payload),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      onPatientCreated(data.id);
      onStatus(`Patient created: ${data.id}`, "success");
    },
    onError: (err) => onStatus(formatError(err), "error"),
  });

  const patientsQuery = useQuery({
    queryKey: ["patients", isAuthenticated],
    queryFn: listPatients,
    enabled: Boolean(isAuthenticated),
  });

  const selectedPatient = (patientsQuery.data ?? []).find((patient) => patient.id === lookupPatientId);
  const lastPatient = (patientsQuery.data ?? []).find((patient) => patient.id === lastPatientId);

  useEffect(() => {
    if (patientsQuery.error) {
      onStatus(formatError(patientsQuery.error), "error");
    }
  }, [onStatus, patientsQuery.error]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Patients</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {canWrite ? (
          <form className="space-y-2" onSubmit={patientForm.handleSubmit((v) => createPatientMutation.mutate(v))}>
            <Input placeholder="First name" {...patientForm.register("first_name")} />
            <Input placeholder="Last name" {...patientForm.register("last_name")} />
            <div className="space-y-1">
              <Label>Date of birth</Label>
              <Input type="date" {...patientForm.register("date_of_birth")} />
            </div>
            <Input placeholder="Phone" {...patientForm.register("phone")} />
            <Input placeholder="Email" {...patientForm.register("email")} />
            <Input placeholder="Insurance number" {...patientForm.register("insurance_number")} />
            <Button type="submit" className="w-full" disabled={!isAuthenticated || createPatientMutation.isPending}>
              Create Patient
            </Button>
          </form>
        ) : (
          <p className="text-xs text-mutedForeground">Read-only mode. Login as doctor/admin to create patients.</p>
        )}
        <select
          className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
          value={lookupPatientId}
          onChange={(e) => setLookupPatientId(e.target.value)}
        >
          <option value="">Select a patient to view details</option>
          {(patientsQuery.data ?? []).map((patient) => (
            <option key={patient.id} value={patient.id}>
              {formatPatientLabel(patient)}
            </option>
          ))}
        </select>
        <p className="text-xs text-mutedForeground">
          Last patient: {lastPatient ? formatPatientLabel(lastPatient) : "none"}
        </p>
        {patientsQuery.isFetching ? (
          <p className="text-sm text-mutedForeground">Loading patient details...</p>
        ) : selectedPatient ? (
          <div className="grid gap-3 rounded-md border border-border bg-muted/30 p-3 sm:grid-cols-2">
            <div>
              <p className="text-xs text-mutedForeground">Full name</p>
              <p className="text-sm font-medium">{`${selectedPatient.first_name} ${selectedPatient.last_name}`}</p>
            </div>
            <div>
              <p className="text-xs text-mutedForeground">Date of birth</p>
              <p className="text-sm font-medium">{selectedPatient.date_of_birth}</p>
            </div>
            <div>
              <p className="text-xs text-mutedForeground">Phone</p>
              <p className="text-sm font-medium">{selectedPatient.phone}</p>
            </div>
            <div>
              <p className="text-xs text-mutedForeground">Email</p>
              <p className="text-sm font-medium">{selectedPatient.email}</p>
            </div>
            <div>
              <p className="text-xs text-mutedForeground">Insurance number</p>
              <p className="text-sm font-medium">{selectedPatient.insurance_number}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-mutedForeground">Select a patient to view details.</p>
        )}
      </CardContent>
    </Card>
  );
}
