import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/auth/ProtectedRoute";
import DashboardLayout from "./components/auth/dashboard/DashboardLayout";

// AUTH
import RegisterPage from "./pages/auth/RegisterPage";
import LoginPage from "./pages/auth/LoginPage";
import { VerifyEmailPage, VerificationPendingPage, VerificationExpiredPage, 
    VerificationSuccessPage } from "./pages/auth/VerifyEmailPage.jsx";
import { ForgotPasswordPage, ResetEmailSentPage, ResetPasswordPage, PasswordResetSuccessPage, 
    ResetPasswordExpiredPage } from "./pages/auth/PasswordResetPages.jsx";

// DASHBOARD
import DashboardPage from "./pages/DashboardPage";
import SettingsPage from "./pages/SettingsPage";

// F1: Device Assessment and Repair Quotation Approval
import F1WorkspaceRouter from "./pages/F1WorkspaceRouter.jsx";

// F2: Spare-Part Inventory and Compatibility Control
import InventoryPage from "./pages/InventoryPage";

// F3: Supplier Quotation Comparison and Selection
import SuppliersPage from "./pages/suppliers/SuppliersPage";

// F4: Temporary Replacement-Device Lending and Return
import LoanDevicesPage from "./pages/loans/LoanDevicesPage";
import LoanAdministrationPage from "./pages/loans/LoanAdministrationPage";

// F5: Repair Execution and Quality Verification
import ExecutionWorkspace from "./modules/execution/ExecutionWorkspace";

// F6: Purchase Orders and Supplier Delivery Reconciliation
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage";

// F7: Repair Invoicing and Online Payment Reconciliation
import InvoiceListPage from "./pages/InvoiceListPage";
import InvoiceCreatePage from "./pages/InvoiceCreatePage";
import InvoiceDetailsPage from "./pages/InvoiceDetailsPage";
import InvoiceAdjustmentPage from "./pages/InvoiceAdjustmentPage";
import PaymentHistoryPage from "./pages/PaymentHistoryPage";
import PaymentDetailsPage from "./pages/PaymentDetailsPage";
import PaymentResultPage from "./pages/PaymentResultPage";

//F8: Repair-or-Replacement Cost Comparison
import CostComparisonPage from "./pages/comparisons/CostComparisonPage";

// F9: Failed-Test Rework Management
import ReworkWorkspace from "./modules/rework/ReworkWorkspace";

// F10: Repair Operations and Cost Reporting
import OperationsReport from "./modules/reports/OperationsReport";

// F11: Defective-Part Returns and Supplier Claims
import SupplierClaimsPage from "./pages/SupplierClaimsPage";

// F12: Stock Replenishment Planning
import ReplenishmentPlansPage from "./pages/ReplenishmentPlansPage";

// F13: Service Appointment Booking and Rescheduling
import AppointmentPage from "./pages/AppointmentPage";

// F14: Service Complaints and Charge Dispute Resolution
import ComplaintListPage from "./pages/complaints/ComplaintListPage";
import ComplaintCreatePage from "./pages/complaints/ComplaintCreatePage";
import ComplaintDetailsPage from "./pages/complaints/ComplaintDetailsPage";

// F15: Device Pickup, Delivery and Collection Management
import DeviceTransportPage from "./pages/transport/DeviceTransportPage";

// F16: Repair Warranty Claims and Follow-Up Resolution
import RepairWarrantyPage from "./pages/warranty/RepairWarrantyPage";

function App() {
    return (
        <BrowserRouter>
            <Routes>
                {/* AUTH-01: Registration */}
                <Route
                    path="/register"
                    element={<RegisterPage />}
                />

                {/* AUTH-02: Login */}
                <Route
                    path="/login"
                    element={<LoginPage />}
                />

                {/* AUTH-03: Email Verification */}
                <Route
                    path="/verify-email"
                    element={<VerifyEmailPage />}
                />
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

                {/* Dashboard */}
                <Route
                    element={
                        <ProtectedRoute>
                            <DashboardLayout />
                        </ProtectedRoute>
                    }
                >
                    {/* All six roles */}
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
                            <ProtectedRoute
                                allowedRoles={["Customer"]}
                            >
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
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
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
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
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
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
                            >
                                <PaymentHistoryPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/payments/:id"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
                            >
                                <PaymentDetailsPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/payment/result"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer"]}
                            >
                                <PaymentResultPage />
                            </ProtectedRoute>
                        }
                    />

                    {/* F8: Repair Cost Comparison */}
                    <Route
                        path="/cost-comparison"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer"]}
                            >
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

                    {/* F10: Operations Reports */}
                    <Route
                        path="/reports/operations"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Manager", "Admin"]}
                            >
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

                    {/* F14: Complaints & Disputes */}
                    <Route
                        path="/complaints"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
                            >
                                <ComplaintListPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/complaints/new"
                        element={
                            <ProtectedRoute
                                allowedRoles={["Customer"]}
                            >
                                <ComplaintCreatePage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/complaints/:id"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "Customer",
                                    "Manager",
                                    "Admin",
                                ]}
                            >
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

                    {/* Account Settings: All six roles */}
                    <Route
                        path="/settings"
                        element={<SettingsPage />}
                    />                
                </Route>

                {/* DEFAULT ROUTES */}
                <Route
                    path="/"
                    element={
                        <Navigate
                            to="/login"
                            replace
                        />
                    }
                />
                <Route
                    path="*"
                    element={
                        <Navigate
                            to="/dashboard"
                            replace
                        />
                    }
                />
            </Routes>
        </BrowserRouter>
    );
}

export default App;