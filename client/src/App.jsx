import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";

import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import InventoryPage from "./pages/InventoryPage";
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage";
import SupplierClaimsPage from "./pages/SupplierClaimsPage";
import ReplenishmentPlansPage from "./pages/ReplenishmentPlansPage";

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

const inventoryRoles = ["Inventory Officer", "Manager", "Admin"];

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/login" element={<LoginPage />} />

                <Route
                    path="/dashboard"
                    element={
                        <ProtectedRoute>
                            <DashboardPage />
                        </ProtectedRoute>
                    }
                />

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

                <Route
                    path="/inventory"
                    element={
                        <ProtectedRoute allowedRoles={inventoryRoles}>
                            <InventoryPage />
                        </ProtectedRoute>
                    }
                />

                <Route
                    path="/purchase-orders"
                    element={
                        <ProtectedRoute allowedRoles={inventoryRoles}>
                            <PurchaseOrdersPage />
                        </ProtectedRoute>
                    }
                />

                <Route
                    path="/supplier-claims"
                    element={
                        <ProtectedRoute allowedRoles={inventoryRoles}>
                            <SupplierClaimsPage />
                        </ProtectedRoute>
                    }
                />

                <Route
                    path="/replenishment-plans"
                    element={
                        <ProtectedRoute allowedRoles={inventoryRoles}>
                            <ReplenishmentPlansPage />
                        </ProtectedRoute>
                    }
                />

                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;