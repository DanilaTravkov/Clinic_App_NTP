const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type RegisterPayload = {
  email: string;
  password: string;
  role?: "patient" | "doctor" | "admin";
  roleProvisionKey?: string;
};

export type LoginPayload = {
  email: string;
  password: string;
};

export type PatientPayload = {
  first_name: string;
  last_name: string;
  date_of_birth: string;
  phone: string;
  email: string;
  insurance_number: string;
};

export type Patient = {
  id: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  phone: string;
  email: string;
  insurance_number: string;
};

export type Invoice = {
  id: string;
  patient_id: string;
  appointment_id: string;
  amount: number;
  status: string;
  issued_at: string;
};

export type Appointment = {
  id: string;
  patient_id: string;
  doctor_id: string;
  date_time: string;
  status: string;
};

export type AppointmentPayload = {
  patient_id: string;
  doctor_id: string;
  date_time: string;
  status: string;
};

export type MedicalRecordPayload = {
  patient_id: string;
  diagnosis: string;
  treatment: string;
  notes: string;
  created_at: string;
};

export type InvoicePayload = {
  patient_id: string;
  appointment_id: string;
  amount: number;
  status: string;
};

export type MeResponse = {
  id: string;
  email: string;
  role: "patient" | "doctor" | "admin" | "unknown";
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const hasBody = typeof init?.body !== "undefined";
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    const message = text || `Request failed`;
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function register(payload: RegisterPayload) {
  const { roleProvisionKey, ...body } = payload;
  return request("/auth/register", {
    method: "POST",
    headers: roleProvisionKey ? { "x-role-provision-key": roleProvisionKey } : undefined,
    body: JSON.stringify(body),
  });
}

export function login(payload: LoginPayload) {
  return request<{ role: "patient" | "doctor" | "admin" | "unknown" }>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logout() {
  return request<void>("/auth/logout", {
    method: "POST",
  });
}

export function getSession() {
  return request<{
    authenticated: boolean;
    role?: "patient" | "doctor" | "admin" | "unknown";
    id?: string;
    email?: string;
  }>(
    "/auth/session",
    {
    method: "GET",
    }
  );
}

export function getMe() {
  return request<MeResponse>("/auth/me", { method: "GET" });
}

export function listDoctors() {
  return request<Array<{ id: string; email: string; role: string }>>("/auth/doctors", { method: "GET" });
}

export function createProvisionKey(bootstrapKey: string) {
  return request<{ key: string }>("/auth/provision-keys", {
    method: "POST",
    headers: { "x-bootstrap-key": bootstrapKey },
  });
}

export function createPatient(payload: PatientPayload) {
  return request<{ id: string; first_name: string; last_name: string }>("/patients", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listPatients() {
  return request<Patient[]>("/patients", {
    method: "GET",
  });
}

export function getPatient(patientId: string) {
  return request<Patient>(`/patients/${patientId}`, {
    method: "GET",
  });
}

export function getMyPatient() {
  return request<Patient>("/patients/me", { method: "GET" });
}

export function createAppointment(payload: AppointmentPayload) {
  return request<Appointment>("/appointments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createMedicalRecord(payload: MedicalRecordPayload) {
  return request<{ id: string }>("/medical-records", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAppointmentsByPatient(patientId: string) {
  return request<Appointment[]>(`/appointments/patient/${patientId}`, {
    method: "GET",
  });
}

export function listAppointments() {
  return request<Appointment[]>("/appointments", {
    method: "GET",
  });
}

export function listInvoices(patientId: string) {
  return request<Invoice[]>(`/invoices/patient/${patientId}`, {
    method: "GET",
  });
}

export function listMyInvoices() {
  return request<Invoice[]>("/invoices/me", {
    method: "GET",
  });
}

export function createInvoice(payload: InvoicePayload) {
  return request<{ id: string }>("/invoices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function payInvoice(invoiceId: string) {
  return request<{ id: string; status: string }>(`/invoices/${invoiceId}/pay`, {
    method: "POST",
  });
}
