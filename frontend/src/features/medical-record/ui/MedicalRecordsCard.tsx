import { useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { createMedicalRecord, listPatients } from "@/lib/api";
import { combineDateAndTime, formatPatientLabel, localDateValue, localTimeValue } from "@/lib/formats";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const medicalRecordSchema = z.object({
  patient_id: z.string().min(1),
  diagnosis: z.string().min(1),
  treatment: z.string().min(1),
  notes: z.string().min(1),
  date: z.string().min(1),
  time: z.string().min(1),
});

type MedicalRecordValues = z.infer<typeof medicalRecordSchema>;

type MedicalRecordsCardProps = {
  isAuthenticated: boolean;
  canWrite: boolean;
  patientId: string;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
};

export function MedicalRecordsCard({ isAuthenticated, canWrite, patientId, onStatus }: MedicalRecordsCardProps) {
  const medicalRecordForm = useForm<MedicalRecordValues>({
    resolver: zodResolver(medicalRecordSchema),
    defaultValues: {
      patient_id: "",
      diagnosis: "Routine check",
      treatment: "Observation",
      notes: "Initial clinical note.",
      date: localDateValue(),
      time: localTimeValue(),
    },
  });

  const patientsQuery = useQuery({
    queryKey: ["patients", isAuthenticated],
    queryFn: listPatients,
    enabled: Boolean(isAuthenticated && canWrite),
  });

  useEffect(() => {
    if (patientId) {
      medicalRecordForm.setValue("patient_id", patientId);
    }
  }, [medicalRecordForm, patientId]);

  useEffect(() => {
    if (!medicalRecordForm.getValues("patient_id")) {
      const firstPatient = patientsQuery.data?.[0];
      if (firstPatient) {
        medicalRecordForm.setValue("patient_id", firstPatient.id);
      }
    }
  }, [medicalRecordForm, patientsQuery.data]);

  const createMedicalRecordMutation = useMutation({
    mutationFn: (payload: MedicalRecordValues) =>
      createMedicalRecord({
        patient_id: payload.patient_id,
        diagnosis: payload.diagnosis,
        treatment: payload.treatment,
        notes: payload.notes,
        created_at: combineDateAndTime(payload.date, payload.time),
      }),
    onSuccess: (data) => onStatus(`Medical record created: ${data.id}`, "success"),
    onError: (err) => onStatus(formatError(err), "error"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Medical Records</CardTitle>
      </CardHeader>
      <CardContent>
        {canWrite ? (
          <form
            className="space-y-2"
            onSubmit={medicalRecordForm.handleSubmit((v) => createMedicalRecordMutation.mutate(v))}
          >
            <div className="space-y-1">
              <Label>Patient</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...medicalRecordForm.register("patient_id")}
              >
                <option value="" disabled>Select a patient</option>
                {(patientsQuery.data ?? []).map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {formatPatientLabel(patient)}
                  </option>
                ))}
              </select>
            </div>
            <Input placeholder="Diagnosis" {...medicalRecordForm.register("diagnosis")} />
            <Input placeholder="Treatment" {...medicalRecordForm.register("treatment")} />
            <Textarea placeholder="Notes" {...medicalRecordForm.register("notes")} />
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Date</Label>
                <Input type="date" {...medicalRecordForm.register("date")} />
              </div>
              <div className="space-y-1">
                <Label>Time</Label>
                <Input type="time" {...medicalRecordForm.register("time")} />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={!isAuthenticated || createMedicalRecordMutation.isPending}>
              Create Medical Record
            </Button>
          </form>
        ) : (
          <p className="text-xs text-mutedForeground">
            Read-only mode. Login as doctor/admin to create medical records.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
