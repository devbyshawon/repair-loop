import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";

import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import InventoryPage from "./pages/InventoryPage";
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage";
import SupplierClaimsPage from "./pages/SupplierClaimsPage";

import {
    VerifyEmailPage,
    VerificationPendingPage,
    VerificationExpiredPage,
    VerificationSuccessPage,
} from "./pages/auth/VerifyEmailPage.jsx";

import {
    ForgotPasswordPage,
    ResetEmailSentPage,
    ResetPasswordPage,
    PasswordResetSuccessPage,
    ResetPasswordExpiredPage,
} from "./pages/auth/PasswordResetPages.jsx";

function App() {
    return (
        <BrowserRouter>
            <Routes>
                {/* AUTH-01: Registration */}
                <Route path="/register" element={<RegisterPage />} />

                {/* AUTH-02: Login */}
                <Route path="/login" element={<LoginPage />} />

                <Route
                    path="/dashboard"
                    element={
                        <ProtectedRoute>
                            <DashboardPage />
                        </ProtectedRoute>
                    }
                />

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

                {/* F2: Inventory */}
                <Route
                    path="/inventory"
                    element={
                        <ProtectedRoute
                            allowedRoles={[
                                "Inventory Officer",
                                "Manager",
                                "Admin",
                            ]}
                        >
                            <InventoryPage />
                        </ProtectedRoute>
                    }
                />

                {/* F6: Purchase Orders */}
                <Route
                    path="/purchase-orders"
                    element={
                        <ProtectedRoute
                            allowedRoles={[
                                "Inventory Officer",
                                "Manager",
                                "Admin",
                            ]}
                        >
                            <PurchaseOrdersPage />
                        </ProtectedRoute>
                    }
                />

                {/* F11: Supplier Claims */}
                <Route
                    path="/supplier-claims"
                    element={
                        <ProtectedRoute
                            allowedRoles={[
                                "Inventory Officer",
                                "Manager",
                                "Admin",
                            ]}
                        >
                            <SupplierClaimsPage />
                        </ProtectedRoute>
                    }
                />

                {/* Default route */}
                <Route path="/" element={<Navigate to="/login" replace />} />

                {/* Unknown route */}
                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;