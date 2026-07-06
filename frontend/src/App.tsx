import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { CrmProvider } from "@/app/providers/CrmContext";
import { AdminPage } from "@/pages/admin/ui/AdminPage";
import { LoginPage } from "@/pages/auth/ui/LoginPage";
import { RegisterPage } from "@/pages/auth/ui/RegisterPage";
import { BillingPage } from "@/pages/billing/ui/BillingPage";
import { MedicalPage } from "@/pages/medical/ui/MedicalPage";
import { OverviewPage } from "@/pages/overview/ui/OverviewPage";
import { PatientsPage } from "@/pages/patients/ui/PatientsPage";
import { CrmLayout } from "@/widgets/crm-layout/ui/CrmLayout";

export function App() {
  return (
    <CrmProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/auth/login" element={<LoginPage />} />
          <Route path="/auth/register" element={<RegisterPage />} />
          <Route path="/auth" element={<Navigate to="/auth/login" replace />} />
          <Route path="/" element={<CrmLayout />}>
            <Route index element={<OverviewPage />} />
            <Route path="patients" element={<PatientsPage />} />
            <Route path="medical" element={<MedicalPage />} />
            <Route path="billing" element={<BillingPage />} />
            <Route path="admin" element={<AdminPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </CrmProvider>
  );
}
