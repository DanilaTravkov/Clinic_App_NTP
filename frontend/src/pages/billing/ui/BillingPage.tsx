import { useCrm } from "@/app/providers/CrmContext";
import { InvoicesCard } from "@/features/invoice/ui/InvoicesCard";
import { MyInvoicesCard } from "@/features/invoice/ui/MyInvoicesCard";

export function BillingPage() {
  const {
    isAuthenticated,
    role,
    lastPatientId,
    appointmentId,
    invoicePatientId,
    setInvoicePatientId,
    setStatus,
  } = useCrm();
  const canWrite = role === "doctor" || role === "admin";

  if (role === "patient") {
    return <MyInvoicesCard enabled={isAuthenticated} onStatus={setStatus} />;
  }

  return (
    <InvoicesCard
      isAuthenticated={isAuthenticated}
      canWrite={canWrite}
      patientId={lastPatientId}
      appointmentId={appointmentId}
      invoicePatientId={invoicePatientId}
      setInvoicePatientId={setInvoicePatientId}
      onStatus={setStatus}
    />
  );
}
