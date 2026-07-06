import { useEffect, useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { createInvoice, listAppointments, listInvoices, listPatients } from "@/lib/api";
import { formatAppointmentLabel, formatPatientLabel } from "@/lib/formats";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const invoiceSchema = z.object({
  patient_id: z.string().min(1),
  appointment_id: z.string().min(1),
  amount: z.number().positive(),
  status: z.string().min(1),
});

type InvoiceValues = z.infer<typeof invoiceSchema>;

type InvoicesCardProps = {
  isAuthenticated: boolean;
  canWrite: boolean;
  patientId: string;
  appointmentId: string;
  invoicePatientId: string;
  setInvoicePatientId: (value: string) => void;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
};

export function InvoicesCard({
  isAuthenticated,
  canWrite,
  patientId,
  appointmentId,
  invoicePatientId,
  setInvoicePatientId,
  onStatus,
}: InvoicesCardProps) {
  const invoiceForm = useForm<InvoiceValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      patient_id: "",
      appointment_id: "",
      amount: 150,
      status: "unpaid",
    },
  });
  const selectedPatientId = invoiceForm.watch("patient_id");

  const patientsQuery = useQuery({
    queryKey: ["patients", isAuthenticated],
    queryFn: listPatients,
    enabled: Boolean(isAuthenticated),
  });

  const appointmentsQuery = useQuery({
    queryKey: ["appointments", isAuthenticated],
    queryFn: listAppointments,
    enabled: Boolean(isAuthenticated && canWrite),
  });

  useEffect(() => {
    if (patientId) {
      invoiceForm.setValue("patient_id", patientId);
    }
  }, [invoiceForm, patientId]);

  useEffect(() => {
    if (!invoiceForm.getValues("patient_id")) {
      const firstPatient = patientsQuery.data?.[0];
      if (firstPatient) {
        invoiceForm.setValue("patient_id", firstPatient.id);
      }
    }
  }, [invoiceForm, patientsQuery.data]);

  useEffect(() => {
    if (appointmentId) {
      invoiceForm.setValue("appointment_id", appointmentId);
    }
  }, [appointmentId, invoiceForm]);

  const selectableAppointments = useMemo(
    () =>
      (appointmentsQuery.data ?? []).filter((appointment) => {
        return selectedPatientId ? appointment.patient_id === selectedPatientId : true;
      }),
    [appointmentsQuery.data, selectedPatientId]
  );

  useEffect(() => {
    const currentAppointmentId = invoiceForm.getValues("appointment_id");
    if (currentAppointmentId && selectableAppointments.some((appointment) => appointment.id === currentAppointmentId)) {
      return;
    }

    const firstAppointment = selectableAppointments[0];
    invoiceForm.setValue("appointment_id", firstAppointment?.id ?? "");
  }, [invoiceForm, selectableAppointments]);

  const createInvoiceMutation = useMutation({
    mutationFn: (payload: InvoiceValues) => createInvoice(payload),
    onSuccess: (data) => onStatus(`Invoice created: ${data.id}`, "success"),
    onError: (err) => onStatus(formatError(err), "error"),
  });

  const invoicesQuery = useQuery({
    queryKey: ["invoices", invoicePatientId, isAuthenticated],
    queryFn: () => listInvoices(invoicePatientId),
    enabled: Boolean(isAuthenticated && invoicePatientId),
  });

  useEffect(() => {
    if (invoicesQuery.error) {
      onStatus(formatError(invoicesQuery.error), "error");
    }
  }, [invoicesQuery.error, onStatus]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoices</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {canWrite ? (
          <form className="space-y-2" onSubmit={invoiceForm.handleSubmit((v) => createInvoiceMutation.mutate(v))}>
            <div className="space-y-1">
              <Label>Patient</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...invoiceForm.register("patient_id")}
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
              <Label>Appointment</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...invoiceForm.register("appointment_id")}
              >
                <option value="" disabled>Select an appointment</option>
                {selectableAppointments.map((appointment) => (
                  <option key={appointment.id} value={appointment.id}>
                    {formatAppointmentLabel(appointment)}
                  </option>
                ))}
              </select>
            </div>
            <Input
              type="number"
              step="0.01"
              placeholder="Amount"
              {...invoiceForm.register("amount", { valueAsNumber: true })}
            />
            <div className="space-y-1">
              <Label>Status</Label>
              <select
                className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
                {...invoiceForm.register("status")}
              >
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </div>
            <Button type="submit" className="w-full" disabled={!isAuthenticated || createInvoiceMutation.isPending}>
              Create Invoice (HTTP)
            </Button>
          </form>
        ) : (
          <p className="text-xs text-mutedForeground">Read-only mode. Login as doctor/admin to create invoices.</p>
        )}

        <select
          className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
          value={invoicePatientId}
          onChange={(e) => setInvoicePatientId(e.target.value)}
        >
          <option value="">Select a patient for invoice list</option>
          {(patientsQuery.data ?? []).map((patient) => (
            <option key={patient.id} value={patient.id}>
              {formatPatientLabel(patient)}
            </option>
          ))}
        </select>
        {invoicesQuery.isFetching ? (
          <p className="text-sm text-mutedForeground">Loading invoices...</p>
        ) : (invoicesQuery.data ?? []).length > 0 ? (
          <div className="space-y-2">
            {(invoicesQuery.data ?? []).map((invoice) => (
              <div key={invoice.id} className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                <p><span className="text-mutedForeground">Invoice ID:</span> {invoice.id}</p>
                <p><span className="text-mutedForeground">Amount:</span> ${invoice.amount.toFixed(2)}</p>
                <p><span className="text-mutedForeground">Status:</span> {invoice.status}</p>
                <p><span className="text-mutedForeground">Issued:</span> {invoice.issued_at}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-mutedForeground">No invoices loaded yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
