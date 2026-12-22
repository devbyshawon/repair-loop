import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";
import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import {
  VerifyEmailPage, VerificationPendingPage,
  VerificationExpiredPage, VerificationSuccessPage,
} from "./pages/auth/VerifyEmailPage.jsx";
import {
  ForgotPasswordPage, ResetEmailSentPage, ResetPasswordPage,
  PasswordResetSuccessPage, ResetPasswordExpiredPage,
} from "./pages/auth/PasswordResetPages.jsx";

const LoanDevicesPage = lazy(() => import("./pages/loans/LoanDevicesPage"));
const LoanAdministrationPage = lazy(() => import("./pages/loans/LoanAdministrationPage"));
const CostComparisonPage = lazy(() => import("./pages/comparisons/CostComparisonPage"));
const RepairWarrantyPage = lazy(() => import("./pages/warranty/RepairWarrantyPage"));
const IntakeWorkspace = lazy(() => import("./modules/intake/IntakeWorkspace"));
const ExecutionWorkspace = lazy(() => import("./modules/execution/ExecutionWorkspace"));
const DeviceTransportPage = lazy(() => import("./pages/transport/DeviceTransportPage"));

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<p role="status">Loading RepairLoop...</p>}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />

          <Route path="/repair-warranty" element={<ProtectedRoute allowedRoles={["Customer", "Manager", "Admin", "Technician"]}><RepairWarrantyPage /></ProtectedRoute>} />
          <Route path="/repairs/intake" element={<ProtectedRoute allowedRoles={["Customer", "Manager", "Admin", "Technician"]}><IntakeWorkspace /></ProtectedRoute>} />
          <Route path="/repairs/execution" element={<ProtectedRoute allowedRoles={["Customer", "Manager", "Admin", "Technician"]}><ExecutionWorkspace /></ProtectedRoute>} />
          <Route path="/loan-devices" element={<LoanDevicesPage />} />
          <Route path="/device-transport" element={
            <ProtectedRoute allowedRoles={["Customer", "Manager", "Admin", "Delivery Staff"]}>
              <DeviceTransportPage />
            </ProtectedRoute>
          } />
          <Route path="/cost-comparison" element={
            <ProtectedRoute allowedRoles={["Customer"]}>
              <CostComparisonPage />
            </ProtectedRoute>
          } />
          <Route path="/loan-administration" element={
            <ProtectedRoute allowedRoles={["Manager", "Admin"]}>
              <LoanAdministrationPage />
            </ProtectedRoute>
          } />

          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/verification-pending" element={<VerificationPendingPage />} />
          <Route path="/verification-expired" element={<VerificationExpiredPage />} />
          <Route path="/verification-success" element={<VerificationSuccessPage />} />

          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-email-sent" element={<ResetEmailSentPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/password-reset-success" element={<PasswordResetSuccessPage />} />
          <Route path="/reset-password-expired" element={<ResetPasswordExpiredPage />} />

          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
