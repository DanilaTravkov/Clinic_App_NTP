import { useEffect, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { createAppointment, listDoctors } from "@/lib/api";
import { combineDateAndTime, localDateValue, localTimeValue } from "@/lib/formats";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type FormValues = {
  doctor_id: string;
  date: string;
  time: string;
};

type PatientBookingCardProps = {
  enabled: boolean;
  patientId: string;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
  onAppointmentCreated?: (id: string) => void;
};

export function PatientBookingCard({
  enabled,
  patientId,
  onStatus,
  onAppointmentCreated,
}: PatientBookingCardProps) {
  const lastErrorMessageRef = useRef("");
  const doctorsQuery = useQuery({
    queryKey: ["doctors"],
    queryFn: listDoctors,
    enabled,
    retry: false,
  });

  const form = useForm<FormValues>({
    defaultValues: { doctor_id: "", date: localDateValue(), time: localTimeValue() },
  });

  useEffect(() => {
    const first = doctorsQuery.data?.[0];
    if (first?.id) {
      form.setValue("doctor_id", first.id);
    }
  }, [doctorsQuery.data, form]);

  useEffect(() => {
    if (!doctorsQuery.error) return;
    const msg = formatError(doctorsQuery.error);
    if (msg === lastErrorMessageRef.current) return;
    lastErrorMessageRef.current = msg;
    onStatus(msg, "error");
  }, [doctorsQuery.error, onStatus]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      createAppointment({
        patient_id: patientId,
        doctor_id: values.doctor_id,
        date_time: combineDateAndTime(values.date, values.time),
        status: "scheduled",
      }),
    onSuccess: (data) => {
      onAppointmentCreated?.(data.id);
      onStatus(`Appointment booked: ${data.id}`, "success");
    },
    onError: (err) => onStatus(formatError(err), "error"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Book Appointment</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-2" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          <Label>Doctor</Label>
          <select className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm" {...form.register("doctor_id")}>
            {(doctorsQuery.data ?? []).map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.email}
              </option>
            ))}
          </select>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Date</Label>
              <Input type="date" {...form.register("date")} />
            </div>
            <div className="space-y-1">
              <Label>Time</Label>
              <Input type="time" {...form.register("time")} />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={!enabled || !patientId || mutation.isPending}>
            Book Appointment
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
