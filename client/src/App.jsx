import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";
import DashboardLayout from "./components/auth/dashboard/DashboardLayout";

import F1WorkspaceRouter from "./pages/F1WorkspaceRouter.jsx";

import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/DashboardPage";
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

import InventoryPage from "./pages/InventoryPage";
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage";

// F4: Temporary Device Lending
import LoanDevicesPage from "./pages/loans/LoanDevicesPage";
import LoanAdministrationPage from "./pages/loans/LoanAdministrationPage";

// F8: Repair Cost Comparison
import CostComparisonPage from "./pages/comparisons/CostComparisonPage";

import ExecutionWorkspace from "./modules/execution/ExecutionWorkspace";

import SuppliersPage from "./pages/suppliers/SuppliersPage";

import InvoiceListPage from "./pages/InvoiceListPage";
import InvoiceCreatePage from "./pages/InvoiceCreatePage";
import InvoiceDetailsPage from "./pages/InvoiceDetailsPage";
import InvoiceAdjustmentPage from "./pages/InvoiceAdjustmentPage";
import PaymentHistoryPage from "./pages/PaymentHistoryPage";
import PaymentDetailsPage from "./pages/PaymentDetailsPage";
import PaymentResultPage from "./pages/PaymentResultPage";

// F9: Failed-Test Rework Management
import OperationsReport from "./modules/reports/OperationsReport";

import ReworkWorkspace from "./modules/rework/ReworkWorkspace";

import SupplierClaimsPage from "./pages/SupplierClaimsPage";

import AppointmentPage from "./pages/AppointmentPage";

import ComplaintListPage from "./pages/complaints/ComplaintListPage";
import ComplaintCreatePage from "./pages/complaints/ComplaintCreatePage";
import ComplaintDetailsPage from "./pages/complaints/ComplaintDetailsPage";

// F15: Device Pickup, Delivery and Collection Management
import DeviceTransportPage from "./pages/transport/DeviceTransportPage";
import RepairWarrantyPage from "./pages/warranty/RepairWarrantyPage";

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

                    {/* F16: Repair Warranty Claims */}
                    <Route
                        path="/repair-warranty"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                    "Technician",
                                ]}
                            >
                                <RepairWarrantyPage />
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

                    {/* F7: Invoice Management */}
                    <Route
                        path="/invoices"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer", "Manager", "Admin"]}
                            >
                                <InvoiceListPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/invoices/new"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Manager", "Admin"]}
                            >
                                <InvoiceCreatePage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/invoices/:id"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer", "Manager", "Admin"]}
                            >
                                <InvoiceDetailsPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/invoices/:id/adjustments"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Manager", "Admin"]}
                            >
                                <InvoiceAdjustmentPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/payments"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer", "Manager", "Admin"]}
                            >
                                <PaymentHistoryPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/payments/:id"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer", "Manager", "Admin"]}
                            >
                                <PaymentDetailsPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/payment/result"
                        element={
                            <ProtectedRoute allowedRoles={["Customer"]}>
                                <PaymentResultPage />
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

                    {/* F9: Failed-Test Rework Management */}
                    <Route
                        path="/repairs/rework"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Technician",
                                    "Admin",
                                ]}
                            >
                                <ReworkWorkspace />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/reports/operations"
                        element={
                            <ProtectedRoute allowedRoles={["Manager", "Admin"]}>
                                <OperationsReport />
                            </ProtectedRoute>
                        }
                    />

                    {/* F11: Supplier Claims Management */}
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

                    {/* F13: Service Appointment Booking and Management */}
                    <Route
                        path="/appointments"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Technician",
                                    "Admin",
                                ]}
                            >
                                <AppointmentPage />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/complaints"
                        element={
                            <ProtectedRoute allowedRoles={["Customer", "Manager", "Admin"]}>
                                <ComplaintListPage />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/complaints/new"
                        element={
                            <ProtectedRoute allowedRoles={["Customer"]}>
                                <ComplaintCreatePage />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/complaints/:id"
                        element={
                            <ProtectedRoute allowedRoles={["Customer", "Manager", "Admin"]}>
                                <ComplaintDetailsPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F15: Device Pickup, Delivery and Collection */}
                    <Route
                        path="/device-transport"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                    "Delivery Staff",
                                ]}
                            >
                                <DeviceTransportPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* Placeholder for other features not yet integrated */}
                    <Route
                        path="/f15-placeholder"
                        element={
                            <FeaturePlaceholder title="F15 - Coming Soon" />
                        }
                    />

                    {/* F12: Stock Replenishment Planning */}
                    <Route
                        path="/replenishment-plans"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Inventory Officer",
                                    "Manager",
                                    "Admin",
                                ]}
                            >
                                <ReplenishmentPlansPage />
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