import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";
import DashboardLayout from "./components/auth/dashboard/DashboardLayout";

import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import { VerifyEmailPage, VerificationPendingPage, VerificationExpiredPage, 
    VerificationSuccessPage, } from "./pages/auth/VerifyEmailPage.jsx";
import { ForgotPasswordPage, ResetEmailSentPage, ResetPasswordPage, PasswordResetSuccessPage, 
    ResetPasswordExpiredPage, } from "./pages/auth/PasswordResetPages.jsx";

import InvoiceListPage from "./pages/InvoiceListPage.jsx";
import InvoiceDetailsPage from "./pages/InvoiceDetailsPage";
import InvoiceCreatePage from "./pages/InvoiceCreatePage";
import InvoiceAdjustmentPage from "./pages/InvoiceAdjustmentPage";
import PaymentResultPage from "./pages/PaymentResultPage.jsx";
import PaymentHistoryPage from "./pages/PaymentHistoryPage.jsx";
import PaymentDetailsPage from "./pages/PaymentDetailsPage.jsx";
import SuppliersPage from "./pages/suppliers/SuppliersPage.jsx";
import NewRequirementPage from "./pages/suppliers/NewRequirementPage.jsx";

function App() {
    return (
        <BrowserRouter>
            <Routes>
                {/* AUTH-01: Registration */}
                <Route path="/register" element={<RegisterPage />} />

                {/* AUTH-02: Login */}
                <Route path="/login" element={<LoginPage />} />

                {/* AUTH-03: Email Verification */}
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route
                    path="/verification-pending"
                    element={<VerificationPendingPage />}
                />
                <Route
                    path="/verification-expired"
                    element={<VerificationExpiredPage />}
                />
                <Route
                    path="/verification-success"
                    element={<VerificationSuccessPage />}
                />

                {/* AUTH-04: Password Recovery */}
                <Route
                    path="/forgot-password"
                    element={<ForgotPasswordPage />}
                />
                <Route
                    path="/reset-email-sent"
                    element={<ResetEmailSentPage />}
                />
                <Route
                    path="/reset-password"
                    element={<ResetPasswordPage />}
                />
                <Route
                    path="/password-reset-success"
                    element={<PasswordResetSuccessPage />}
                />
                <Route
                    path="/reset-password-expired"
                    element={<ResetPasswordExpiredPage />}
                />

                {/* Protected application layout */}
                <Route
                    path="/"
                    element={
                        <ProtectedRoute>
                            <DashboardLayout />
                        </ProtectedRoute>
                    }
                >
                    <Route
                        index
                        element={<Navigate to="/dashboard" replace />}
                    />

                    {/* Main Dashboard */}
                    <Route
                        path="dashboard"
                        element={<DashboardPage />}
                    />

                    {/* F3: Supplier Quotation Management */}
                    <Route path="suppliers" element={<SuppliersPage />} />
                    <Route path="suppliers/new" element={<NewRequirementPage />} />

                    {/* F7: Invoice Management */}
                    <Route path="invoices" element={<InvoiceListPage />} />
                    <Route path="invoices/:id" element={<InvoiceDetailsPage />} />
                    <Route path="invoices/new" element={<InvoiceCreatePage />} />
                    <Route path="invoices/:id/adjustments" element={<InvoiceAdjustmentPage />} />
                    <Route path="payment/result" element={<PaymentResultPage />} />
                    <Route path="payments" element={<PaymentHistoryPage />} />
                    <Route path="payments/:id" element={<PaymentDetailsPage />} />
                </Route>

                {/* Unknown routes */}
                <Route
                    path="*"
                    element={<Navigate to="/login" replace />}
                />
            </Routes>
        </BrowserRouter>
    );
}

export default App;