import { useCrm } from "@/app/providers/CrmContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AppointmentsCard } from "@/features/appointment/ui/AppointmentsCard";
import { InvoicesCard } from "@/features/invoice/ui/InvoicesCard";
import { MedicalRecordsCard } from "@/features/medical-record/ui/MedicalRecordsCard";
import { PatientsCard } from "@/features/patient/ui/PatientsCard";

export function AdminPage() {
  const context = useCrm();
  const canAccessAdmin = context.role === "admin";

  if (!canAccessAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Admin Workspace</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-mutedForeground">
          Access denied. Login as admin to use this workspace.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <PatientsCard
        isAuthenticated={context.isAuthenticated}
        canWrite={canAccessAdmin}
        lookupPatientId={context.lookupPatientId}
        lastPatientId={context.lastPatientId}
        setLookupPatientId={context.setLookupPatientId}
        onStatus={context.setStatus}
        onPatientCreated={(patientId) => {
          context.setLastPatientId(patientId);
          context.setLookupPatientId(patientId);
          context.setInvoicePatientId(patientId);
        }}
      />
      <AppointmentsCard
        isAuthenticated={context.isAuthenticated}
        canWrite={canAccessAdmin}
        patientId={context.lastPatientId}
        onStatus={context.setStatus}
        onAppointmentCreated={context.setAppointmentId}
      />
      <MedicalRecordsCard
        isAuthenticated={context.isAuthenticated}
        canWrite={canAccessAdmin}
        patientId={context.lastPatientId}
        onStatus={context.setStatus}
      />
      <InvoicesCard
        isAuthenticated={context.isAuthenticated}
        canWrite={canAccessAdmin}
        patientId={context.lastPatientId}
        appointmentId={context.appointmentId}
        invoicePatientId={context.invoicePatientId}
        setInvoicePatientId={context.setInvoicePatientId}
        onStatus={context.setStatus}
      />
    </div>
  );
}
