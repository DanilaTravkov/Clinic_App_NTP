import { useCrm } from "@/app/providers/CrmContext";
import { AppointmentsCard } from "@/features/appointment/ui/AppointmentsCard";
import { PatientBookingCard } from "@/features/appointment/ui/PatientBookingCard";
import { MedicalRecordsCard } from "@/features/medical-record/ui/MedicalRecordsCard";
import { MyPatientProfileCard } from "@/features/patient/ui/MyPatientProfileCard";

export function MedicalPage() {
  const { isAuthenticated, role, lastPatientId, setStatus, setAppointmentId, setLastPatientId } = useCrm();
  const canWrite = role === "doctor" || role === "admin";

  if (role === "patient") {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <MyPatientProfileCard
          enabled={isAuthenticated}
          onStatus={setStatus}
          onPatientId={(id) => setLastPatientId(id)}
        />
        <PatientBookingCard
          enabled={isAuthenticated}
          patientId={lastPatientId}
          onStatus={setStatus}
          onAppointmentCreated={setAppointmentId}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <AppointmentsCard
        isAuthenticated={isAuthenticated}
        canWrite={canWrite}
        patientId={lastPatientId}
        onStatus={setStatus}
        onAppointmentCreated={setAppointmentId}
      />
      <MedicalRecordsCard
        isAuthenticated={isAuthenticated}
        canWrite={canWrite}
        patientId={lastPatientId}
        onStatus={setStatus}
      />
    </div>
  );
}
