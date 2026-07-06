import { useCrm } from "@/app/providers/CrmContext";
import { MyPatientProfileCard } from "@/features/patient/ui/MyPatientProfileCard";
import { PatientsCard } from "@/features/patient/ui/PatientsCard";

export function PatientsPage() {
  const {
    isAuthenticated,
    role,
    lookupPatientId,
    lastPatientId,
    setStatus,
    setLookupPatientId,
    setLastPatientId,
    setInvoicePatientId,
  } = useCrm();

  const canWrite = role === "doctor" || role === "admin";

  if (role === "patient") {
    return (
      <MyPatientProfileCard
        enabled={isAuthenticated}
        onStatus={setStatus}
        onPatientId={(id) => {
          setLastPatientId(id);
          setLookupPatientId(id);
          setInvoicePatientId(id);
        }}
      />
    );
  }

  return (
    <PatientsCard
      isAuthenticated={isAuthenticated}
      canWrite={canWrite}
      lookupPatientId={lookupPatientId}
      lastPatientId={lastPatientId}
      setLookupPatientId={setLookupPatientId}
      onStatus={setStatus}
      onPatientCreated={(patientId) => {
        setLastPatientId(patientId);
        setLookupPatientId(patientId);
        setInvoicePatientId(patientId);
      }}
    />
  );
}
