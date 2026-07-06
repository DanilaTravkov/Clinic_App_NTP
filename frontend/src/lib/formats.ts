export function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function localTimeValue(date = new Date()) {
  const hours = `${date.getHours()}`.padStart(2, "0");
  const minutes = `${date.getMinutes()}`.padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function combineDateAndTime(date: string, time: string) {
  return new Date(`${date}T${time || "00:00"}:00`).toISOString();
}

export function formatPatientLabel(patient: { first_name: string; last_name: string; email: string }) {
  return `${patient.first_name} ${patient.last_name} (${patient.email})`;
}

export function formatAppointmentLabel(appointment: { date_time: string; status: string; patient_id: string }) {
  const date = new Date(appointment.date_time);
  const dateLabel = Number.isNaN(date.getTime()) ? appointment.date_time : date.toLocaleString();
  return `${dateLabel} - ${appointment.status}`;
}
