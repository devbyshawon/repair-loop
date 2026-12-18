import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";
import DashboardLayout from "./components/auth/dashboard/DashboardLayout";

import F1WorkspaceRouter from "./pages/F1WorkspaceRouter.jsx";

import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/DashboardPage";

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

import InventoryPage from "./pages/InventoryPage";
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage";

// F4: Temporary Device Lending
import LoanDevicesPage from "./pages/loans/LoanDevicesPage";
import LoanAdministrationPage from "./pages/loans/LoanAdministrationPage";

// F8: Repair Cost Comparison
import CostComparisonPage from "./pages/comparisons/CostComparisonPage";

import ExecutionWorkspace from "./modules/execution/ExecutionWorkspace";

import SuppliersPage from "./pages/suppliers/SuppliersPage";

// Temporary page for features that have not been integrated yet.
const FeaturePlaceholder = ({ title }) => {
    return (
        <section className="feature-placeholder">
            <h1>{title}</h1>
            <p>
                This feature is not integrated yet. Its workspace will appear
                here when the feature is implemented.
            </p>
        </section>
    );
};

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

                {/* SHARED PROTECTED DASHBOARD LAYOUT */}
                <Route
                    element={
                        <ProtectedRoute>
                            <DashboardLayout />
                        </ProtectedRoute>
                    }
                >
                    {/* DASHBOARD */}
                    <Route
                        path="/dashboard"
                        element={<DashboardPage />}
                    />

                    {/* F1: Repair Intake & Assessment */}
                    <Route
                        path="/repairs/intake"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Technician",
                                    "Admin",
                                ]}
                            >
                                <F1WorkspaceRouter />
                            </ProtectedRoute>
                        }
                    />

                    {/* F2: Spare-Part Inventory */}
                    <Route
                        path="/inventory"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Admin",
                                    "Manager",
                                    "Inventory Officer",
                                ]}
                            >
                                <InventoryPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F3: Supplier Quotation Comparison */}
                    <Route
                        path="/suppliers"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Admin",
                                    "Manager",
                                    "Inventory Officer",
                                ]}
                            >
                                <SuppliersPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F4: Customer Device Lending */}
                    <Route
                        path="/loan-devices"
                        element={
                            <ProtectedRoute allowedRoles={["Customer"]}>
                                <LoanDevicesPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F4: Manager/Admin Loan Administration */}
                    <Route
                        path="/loan-administration"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Admin", "Manager"]}
                            >
                                <LoanAdministrationPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F5: Repair Execution */}
                    <Route
                        path="/repairs/execution"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Technician",
                                    "Admin",
                                ]}
                            >
                                <ExecutionWorkspace />
                            </ProtectedRoute>
                        }
                    />

                    {/* F6: Purchase Orders */}
                    <Route
                        path="/purchase-orders"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Admin",
                                    "Manager",
                                    "Inventory Officer",
                                ]}
                            >
                                <PurchaseOrdersPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F7: Invoices */}
                    <Route
                        path="/invoices"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
                            >
                                <FeaturePlaceholder title="Repair Invoices" />
                            </ProtectedRoute>
                        }
                    />

                    {/* F7: Payments */}
                    <Route
                        path="/payments"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Manager", "Admin"]}
                            >
                                <FeaturePlaceholder title="Payments" />
                            </ProtectedRoute>
                        }
                    />

                    {/* F8: Repair Cost Comparison */}
                    <Route
                        path="/cost-comparison"
                        element={
                            <ProtectedRoute allowedRoles={["Customer"]}>
                                <CostComparisonPage />
                            </ProtectedRoute>
                        }
                    />
                </Route>

                {/* DEFAULT ROUTES */}
                <Route
                    path="/"
                    element={<Navigate to="/login" replace />}
                />

                <Route
                    path="*"
                    element={<Navigate to="/login" replace />}
                />
            </Routes>
        </BrowserRouter>
    );
}

export default App;