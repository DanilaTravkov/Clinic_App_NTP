import { useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { createAppointment, listDoctors, listPatients } from "@/lib/api";
import { combineDateAndTime, formatPatientLabel, localDateValue, localTimeValue } from "@/lib/formats";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const appointmentSchema = z.object({
  patient_id: z.string().min(1),
  doctor_id: z.string().min(1),
  date: z.string().min(1),
  time: z.string().min(1),
  status: z.string().min(1),
});

type AppointmentValues = z.infer<typeof appointmentSchema>;

type AppointmentsCardProps = {
  isAuthenticated: boolean;
  canWrite: boolean;
  patientId: string;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
  onAppointmentCreated: (appointmentId: string) => void;
};

export function AppointmentsCard({
  isAuthenticated,
  canWrite,
  patientId,
  onStatus,
  onAppointmentCreated,
}: AppointmentsCardProps) {
  const appointmentForm = useForm<AppointmentValues>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      patient_id: "",
      doctor_id: "",
      date: localDateValue(),
      time: localTimeValue(),
      status: "completed",
    },
  });

  const patientsQuery = useQuery({
    queryKey: ["patients", isAuthenticated],
    queryFn: listPatients,
    enabled: Boolean(isAuthenticated && canWrite),
  });

  const doctorsQuery = useQuery({
    queryKey: ["doctors", isAuthenticated],
    queryFn: listDoctors,
    enabled: Boolean(isAuthenticated && canWrite),
  });

  useEffect(() => {
    if (patientId) {
      appointmentForm.setValue("patient_id", patientId);
    }
  }, [appointmentForm, patientId]);

  useEffect(() => {
    if (!appointmentForm.getValues("patient_id")) {
      const firstPatient = patientsQuery.data?.[0];
      if (firstPatient) {
        appointmentForm.setValue("patient_id", firstPatient.id);
      }
    }
  }, [appointmentForm, patientsQuery.data]);

  useEffect(() => {
    if (!appointmentForm.getValues("doctor_id")) {
      const firstDoctor = doctorsQuery.data?.[0];
      if (firstDoctor) {
        appointmentForm.setValue("doctor_id", firstDoctor.id);
      }
    }
  }, [appointmentForm, doctorsQuery.data]);

  const createAppointmentMutation = useMutation({
    mutationFn: (payload: AppointmentValues) =>
      createAppointment({
        patient_id: payload.patient_id,
        doctor_id: payload.doctor_id,
        date_time: combineDateAndTime(payload.date, payload.time),
        status: payload.status,
      }),
    onSuccess: (data) => {
      onAppointmentCreated(data.id);
      onStatus(`Appointment created: ${data.id}`, "success");
    },
    onError: (err) => onStatus(formatError(err), "error"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Appointments</CardTitle>
      </CardHeader>
      <CardContent>
        {canWrite ? (
          <form className="space-y-2" onSubmit={appointmentForm.handleSubmit((v) => createAppointmentMutation.mutate(v))}>
            <div className="space-y-1">
              <Label>Patient</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...appointmentForm.register("patient_id")}
              >
                <option value="" disabled>Select a patient</option>
                {(patientsQuery.data ?? []).map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {formatPatientLabel(patient)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Doctor</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...appointmentForm.register("doctor_id")}
              >
                <option value="" disabled>Select a doctor</option>
                {(doctorsQuery.data ?? []).map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Date</Label>
                <Input type="date" {...appointmentForm.register("date")} />
              </div>
              <div className="space-y-1">
                <Label>Time</Label>
                <Input type="time" {...appointmentForm.register("time")} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...appointmentForm.register("status")}
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <Button type="submit" className="w-full" disabled={!isAuthenticated || createAppointmentMutation.isPending}>
              Create Appointment
            </Button>
          </form>
        ) : (
          <p className="text-xs text-mutedForeground">Read-only mode. Login as doctor/admin to create appointments.</p>
        )}
      </CardContent>
    </Card>
  );
}
