import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { getSession } from "../utils/authSession";
import { caseRequest } from "../services/intakeService";
import { getComplaints } from "../services/complaintService";
import { createAppointmentService } from "../services/appointmentService";
import { getInvoices, formatBDT, formatInvoiceDate } from "../services/invoicingService";
import SidebarIcon from "../components/auth/dashboard/SidebarIcon";

import API from "../services/authService";
import { createInventoryService } from "../services/inventoryService";
import ManagerAdminOverview from "../components/auth/dashboard/ManagerAdminOverview";
import "../styles/manager-admin-dashboard.css";


const getArray = (result, key) => {
    if (Array.isArray(result)) {
        return result;
    }
    if (Array.isArray(result?.[key])) {
        return result[key];
    }
    if (Array.isArray(result?.data)) {
        return result.data;
    }
    if (Array.isArray(result?.data?.[key])) {
        return result.data[key];
    }

    return [];
};

const getAppointmentDate = (appointment) =>
    appointment?.slot?.startAt ||
    appointment?.slot?.startTime ||
    appointment?.startAt ||
    appointment?.startTime ||
    appointment?.scheduledAt ||
    appointment?.appointmentDate ||
    appointment?.date ||
    null;

const formatDateTime = (value) => {
    if (!value) {
        return "Date not available";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Date not available";
    }

    return new Intl.DateTimeFormat("en-BD", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Dhaka",
    }).format(date);
};

const getDeviceName = (repairCase) => {
    const device = repairCase?.device || {};

    return [device.brand, device.model, device.category].filter(Boolean).join(" ") || "Repair request";
};

const getStatusClass = (status) =>
    `repair-status repair-status-${String(status || "pending")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}`;

const getDisplayName = (session) =>
    session?.user?.fullName ||
    session?.user?.name ||
    session?.user?.username ||
    session?.user?.email?.split("@")[0] ||
    "there";

function DashboardIcon({ name, className = "" }) {
    return (
        <SidebarIcon
            name={name}
            className={className}
        />
    );
}

function CustomerDashboard({ session }) {
    const [cases, setCases] = useState([]);
    const [appointments, setAppointments] = useState([]);
    const [invoices, setInvoices] = useState([]);
    const [complaints, setComplaints] = useState([]);

    const [loading, setLoading] = useState(true);
    const [loadErrors, setLoadErrors] = useState([]);

    const appointmentApi = useMemo(
        () => createAppointmentService(session?.token),
        [session?.token]
    );

    useEffect(() => {
        let cancelled = false;
        const loadDashboard = async () => {
            setLoading(true);
            setLoadErrors([]);

            const results = await Promise.allSettled([
                caseRequest("/cases"),
                appointmentApi.listAppointments({ page: 1, limit: 50, }),
                getInvoices(),
                getComplaints(),
            ]);

            if (cancelled) {
                return;
            }

            const errors = [];

            if (results[0].status === "fulfilled") {
                setCases(getArray(results[0].value, "cases"));
            } else {
                errors.push("Repair requests");
            }

            if (results[1].status === "fulfilled") {
                setAppointments(
                    getArray(results[1].value, "appointments")
                );
            } else {
                errors.push("Appointments");
            }

            if (results[2].status === "fulfilled") {
                setInvoices(
                    getArray(results[2].value, "invoices")
                );
            } else {
                errors.push("Invoices");
            }

            if (results[3].status === "fulfilled") {
                setComplaints(
                    getArray(results[3].value, "complaints")
                );
            } else {
                errors.push("Complaints");
            }

            setLoadErrors(errors);
            setLoading(false);
        };

        loadDashboard();

        return () => { cancelled = true; };
    }, [appointmentApi]);

    const activeRepairs = cases.filter((item) => {
        const status = String(item.status || "").toLowerCase();

        return !["completed", "delivered", "cancelled", "rejected", "closed"].includes(status);
    });

    const upcomingAppointments = appointments.filter((appointment) => {
        const status = String(appointment.status || "").toUpperCase();
        const date = getAppointmentDate(appointment);

        return (
            status === "BOOKED" &&
            date &&
            new Date(date).getTime() >= Date.now()
        );
    }).sort(
        (a, b) =>
            new Date(getAppointmentDate(a)) -
            new Date(getAppointmentDate(b))
    );

    const unpaidInvoices = invoices.filter(
        (invoice) =>
            Number(invoice.outstandingAmountPaisa || 0) > 0
    );

    const outstandingBalance = unpaidInvoices.reduce(
        (total, invoice) =>
            total + Number(invoice.outstandingAmountPaisa || 0),
        0
    );

    const openComplaints = complaints.filter((complaint) => {
        const status = String(
            complaint.status || ""
        ).toLowerCase();

        return !["resolved", "closed", "rejected", "completed"].includes(status);
    });

    const recentCases = [...cases].sort(
        (a, b) =>
            new Date(b.createdAt || 0) -
            new Date(a.createdAt || 0)
    ).slice(0, 5);

    const customerName = getDisplayName(session);

    const customerStats = [
        {
            title: "Active Repairs",
            value: activeRepairs.length,
            description: "Currently in progress",
            icon: "repairInspection",
            path: "/repairs/intake",
        },
        {
            title: "Upcoming Appointments",
            value: upcomingAppointments.length,
            description: "Confirmed bookings",
            icon: "appointmentManagement",
            path: "/appointments",
        },
        {
            title: "Unpaid Invoices",
            value: unpaidInvoices.length,
            description: `${formatBDT(outstandingBalance)} outstanding`,
            icon: "invoiceManagement",
            path: "/invoices",
        },
        {
            title: "Open Complaints",
            value: openComplaints.length,
            description: "Awaiting resolution",
            icon: "complaintResolution",
            path: "/complaints",
        },
    ];

    const quickActions = [
        {
            label: "Submit Repair Request",
            path: "/repairs/intake",
            icon: "intakeAssessment",
        },
        {
            label: "Book an Appointment",
            path: "/appointments",
            icon: "appointmentManagement",
        },
        {
            label: "My Repair Invoices",
            path: "/invoices",
            icon: "invoiceManagement",
        },
        {
            label: "My Complaints",
            path: "/complaints",
            icon: "complaintResolution",
        },
        {
            label: "Compare Repair Costs",
            path: "/cost-comparison",
            icon: "supplierReview",
        },
        {
            label: "My Deliveries",
            path: "/device-transport",
            icon: "deliveryQueue",
        },
        {
            label: "Temporary Device Lending",
            path: "/loan-devices",
            icon: "loanManagement",
        },
        {
            label: "Repair Execution",
            path: "/repairs/execution",
            icon: "technicianWorkspace",
        },
        {
            label: "Warranty Support",
            path: "/repair-warranty",
            icon: "warrantyManagement",
        },
    ];

    return (
        <div className="customer-dashboard">
            <header className="customer-dashboard-header">
                <div>
                    <h1>Welcome back, {customerName}!</h1>
                    <p>
                        Here's an overview of your repairs and services.
                    </p>
                </div>

                <div className="customer-header-actions">
                    <Link
                        to="/repairs/intake"
                        className="customer-primary-action"
                    >
                        Submit Repair Request
                    </Link>
                </div>
            </header>

            {loadErrors.length > 0 && (
                <div
                    className="customer-dashboard-error"
                    role="alert"
                >
                    Some dashboard information could not be loaded:
                    {" "}{loadErrors.join(", ")}.
                    You can still access those sections below.
                </div>
            )}

            <section className="customer-stats-grid">
                {customerStats.map((stat) => (
                    <Link
                        to={stat.path}
                        className="customer-stat-card role-dashboard-card"
                        key={stat.title}
                    >
                        <div className="customer-stat-heading">
                            <div className="role-dashboard-card-icon">
                                <DashboardIcon
                                    name={stat.icon}
                                    className="role-dashboard-icon"
                                />
                            </div>

                            <span className="customer-stat-title">
                                {stat.title}
                            </span>
                        </div>

                        <strong className="customer-stat-value">
                            {loading ? "—" : stat.value}
                        </strong>

                        <small className="customer-stat-description">
                            {stat.description}
                        </small>
                    </Link>
                ))}
            </section>

            <section className="customer-dashboard-content">
                <div className="customer-dashboard-main-column">
                    <section className="customer-panel">
                        <div className="customer-panel-heading">
                            <div>
                                <h2>Recent Repair Requests</h2>
                                <p>
                                    Track the progress of your devices.
                                </p>
                            </div>

                            <Link
                                to="/repairs/intake"
                                className="customer-text-action"
                            >
                                View all
                            </Link>
                        </div>

                        {loading ? (
                            <p className="customer-dashboard-empty">
                                Loading repair requests...
                            </p>
                        ) : recentCases.length === 0 ? (
                            <div className="customer-dashboard-empty">
                                <h3>No repair requests yet</h3>
                                <p>
                                    Submit a repair request to get started.
                                </p>

                                <Link
                                    to="/repairs/intake"
                                    className="customer-text-action"
                                >
                                    Submit your first request
                                </Link>
                            </div>
                        ) : (
                            <div className="customer-repairs-table-wrap">
                                <table className="customer-repairs-table">
                                    <colgroup>
                                        <col className="repair-col-case" />
                                        <col className="repair-col-device" />
                                        <col className="repair-col-status" />
                                        <col className="repair-col-date" />
                                    </colgroup>

                                    <thead>
                                        <tr>
                                            <th>Case</th>
                                            <th>Device</th>
                                            <th>Status</th>
                                            <th>Submitted</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {recentCases.map((item) => (
                                            <tr key={item._id}>
                                                <td>
                                                    <strong className="repair-case-number">
                                                        {item.caseNumber || "Repair request"}
                                                    </strong>
                                                </td>

                                                <td className="repair-device-cell">
                                                    {getDeviceName(item)}
                                                </td>

                                                <td>
                                                    <span
                                                        className={getStatusClass(item.status)}
                                                    >
                                                        {item.status || "Pending"}
                                                    </span>
                                                </td>

                                                <td className="repair-date-cell">
                                                    {formatInvoiceDate(item.createdAt)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    <section className="customer-panel customer-invoice-panel">
                        <div className="customer-panel-heading">
                            <div>
                                <h2>Invoice Summary</h2>
                                <p>
                                    Your outstanding repair payments.
                                </p>
                            </div>

                            <Link
                                to="/invoices"
                                className="customer-text-action"
                            >
                                View invoices
                            </Link>
                        </div>

                        <div className="customer-invoice-summary">
                            <div>
                                <span>Outstanding Balance</span>
                                <strong>
                                    {loading
                                        ? "—"
                                        : formatBDT(outstandingBalance)}
                                </strong>
                            </div>

                            <div>
                                <span>Unpaid Invoices</span>
                                <strong>
                                    {loading
                                        ? "—"
                                        : unpaidInvoices.length}
                                </strong>
                            </div>
                        </div>

                        {!loading &&
                            unpaidInvoices.slice(0, 3).map((invoice) => (
                                <div
                                    className="customer-invoice-row"
                                    key={invoice._id}
                                >
                                    <div>
                                        <strong>
                                            {invoice.invoiceNumber || "Invoice"}
                                        </strong>

                                        <small>
                                            {formatInvoiceDate(invoice.issuedAt)}
                                        </small>
                                    </div>

                                    <strong>
                                        {formatBDT(
                                            invoice.outstandingAmountPaisa
                                        )}
                                    </strong>
                                </div>
                            ))}

                        {!loading && unpaidInvoices.length === 0 && (
                            <p className="customer-dashboard-empty">
                                You have no outstanding invoices.
                            </p>
                        )}
                    </section>
                </div>

                <aside className="customer-dashboard-right-column">
                    <section className="customer-panel appointment-panel">
                        <div className="customer-panel-heading appointment-panel-heading">
                            <h2>Upcoming Appointments</h2>
                            <Link
                                to="/appointments"
                                className="customer-text-action"
                            >
                                View all
                            </Link>
                        </div>

                        {loading ? (
                            <p className="customer-dashboard-empty">
                                Loading appointments...
                            </p>
                        ) : upcomingAppointments.length === 0 ? (
                            <div className="customer-dashboard-empty">
                                <p>No upcoming appointments.</p>

                                <Link
                                    to="/appointments"
                                    className="customer-text-action"
                                >
                                    Book an appointment
                                </Link>
                            </div>
                        ) : (
                            upcomingAppointments.slice(0, 3).map(
                                (appointment) => {
                                    const service =
                                        appointment.serviceType?.name ||
                                        appointment.service?.name ||
                                        appointment.serviceName ||
                                        "Repair service";

                                    return (
                                        <div
                                            className="customer-upcoming-item"
                                            key={appointment._id}
                                        >
                                            <strong>{service}</strong>

                                            <p>
                                                {formatDateTime(
                                                    getAppointmentDate(
                                                        appointment
                                                    )
                                                )}
                                            </p>

                                            <small>
                                                {appointment.status || "BOOKED"}
                                            </small>
                                        </div>
                                    );
                                }
                            )
                        )}
                    </section>

                    <section className="customer-panel quick-actions-panel">
                        <h2>Quick Actions</h2>
                        <div className="customer-quick-links">
                            {quickActions.map((action) => (
                                <Link
                                    to={action.path}
                                    key={action.path}
                                >
                                    <DashboardIcon
                                        name={action.icon}
                                        className="role-dashboard-quick-icon"
                                    />

                                    {action.label}
                                </Link>
                            ))}
                        </div>
                    </section>
                </aside>
            </section>
        </div>
    );
}

const roleDashboardConfig = {
    Manager: {
        description:
            "Monitor repair operations, coordinate teams, and oversee business activities.",

        primaryAction: {
            label: "View Operations Report",
            path: "/reports/operations",
        },

        cards: [
            {
                icon: "managerOverview",
                title: "Repair Operations",
                description:
                    "Review repair requests, execution, and rework.",
                path: "/repairs/intake",
            },
            {
                icon: "supplierReview",
                title: "Supplier Quotations",
                description:
                    "Review supplier quotations and comparisons.",
                path: "/suppliers",
            },
            {
                icon: "invoiceManagement",
                title: "Invoice Management",
                description:
                    "Review invoices and financial records.",
                path: "/invoices",
            },
            {
                icon: "operationsReports",
                title: "Operations Reports",
                description:
                    "Review repair operations and cost reports.",
                path: "/reports/operations",
            },
        ],

        groups: [
            {
                title: "Repair Operations",
                description:
                    "Access repair intake, execution, and rework workspaces.",
                links: [
                    {
                        label: "Repair Intake & Assessment",
                        path: "/repairs/intake",
                    },
                    {
                        label: "Repair Execution",
                        path: "/repairs/execution",
                    },
                    {
                        label: "Rework Management",
                        path: "/repairs/rework",
                    },
                    {
                        label: "Warranty Claims",
                        path: "/repair-warranty",
                    },
                ],
            },
            {
                title: "Procurement & Inventory",
                description:
                    "Manage suppliers, purchasing, and stock planning.",
                links: [
                    {
                        label: "Spare-Part Inventory",
                        path: "/inventory",
                    },
                    {
                        label: "Supplier Quotation Comparison",
                        path: "/suppliers",
                    },
                    {
                        label: "Purchase Orders",
                        path: "/purchase-orders",
                    },
                    {
                        label: "Supplier Claims",
                        path: "/supplier-claims",
                    },
                    {
                        label: "Stock Replenishment Planning",
                        path: "/replenishment-plans",
                    },
                ],
            },
            {
                title: "Customer Services & Finance",
                description:
                    "Oversee customer services, payments, and delivery.",
                links: [
                    {
                        label: "Loan Device Management",
                        path: "/loan-administration",
                    },
                    {
                        label: "Invoices",
                        path: "/invoices",
                    },
                    {
                        label: "Payments",
                        path: "/payments",
                    },
                    {
                        label: "Service Appointments",
                        path: "/appointments",
                    },
                    {
                        label: "Complaints & Disputes",
                        path: "/complaints",
                    },
                    {
                        label: "Pickup & Delivery",
                        path: "/device-transport",
                    },
                ],
            },
        ],
    },

    Technician: {
        description:
            "Access your repair assignments, execution workspace, and service appointments.",

        primaryAction: {
            label: "Open Repair Execution",
            path: "/repairs/execution",
        },

        cards: [
            {
                icon: "assignedRepair",
                title: "Assigned Repair Cases",
                description:
                    "Review repair cases and assessment information.",
                path: "/repairs/intake",
            },
            {
                icon: "technicianWorkspace",
                title: "Repair Execution",
                description:
                    "Open the repair execution workspace.",
                path: "/repairs/execution",
            },
            {
                icon: "repairInspection",
                title: "Assigned Rework Cases",
                description:
                    "Access repair rework management.",
                path: "/repairs/rework",
            },
            {
                icon: "appointmentManagement",
                title: "My Appointments",
                description:
                    "Review your service appointments.",
                path: "/appointments",
            },
        ],

        groups: [
            {
                title: "Repair Workspaces",
                description:
                    "Access the repair workflow and related workspaces.",
                links: [
                    {
                        label: "Assigned Repair Cases",
                        path: "/repairs/intake",
                    },
                    {
                        label: "Repair Execution",
                        path: "/repairs/execution",
                    },
                    {
                        label: "Assigned Rework Cases",
                        path: "/repairs/rework",
                    },
                    {
                        label: "Warranty Claims",
                        path: "/repair-warranty",
                    },
                ],
            },
            {
                title: "Service Schedule",
                description:
                    "Access your service appointment workspace.",
                links: [
                    {
                        label: "My Appointments",
                        path: "/appointments",
                    },
                ],
            },
        ],
    },

    "Inventory Officer": {
        description:
            "Manage spare parts, supplier quotations, purchase orders, and stock replenishment.",

        primaryAction: {
            label: "Open Inventory",
            path: "/inventory",
        },

        cards: [
            {
                icon: "stockMonitoring",
                title: "Spare-Part Inventory",
                description:
                    "Manage available spare parts and stock records.",
                path: "/inventory",
            },
            {
                icon: "supplierReview",
                title: "Supplier Quotations",
                description:
                    "Review supplier quotations and comparisons.",
                path: "/suppliers",
            },
            {
                icon: "purchaseManagement",
                title: "Purchase Orders",
                description:
                    "Access purchase order management.",
                path: "/purchase-orders",
            },
            {
                icon: "partsAvailability",
                title: "Stock Replenishment",
                description:
                    "Review stock replenishment planning.",
                path: "/replenishment-plans",
            },
        ],

        groups: [
            {
                title: "Inventory Operations",
                description:
                    "Manage stock and procurement activities.",
                links: [
                    {
                        label: "Spare-Part Inventory",
                        path: "/inventory",
                    },
                    {
                        label: "Supplier Quotation Comparison",
                        path: "/suppliers",
                    },
                    {
                        label: "Purchase Orders",
                        path: "/purchase-orders",
                    },
                    {
                        label: "Stock Replenishment Planning",
                        path: "/replenishment-plans",
                    },
                ],
            },
            {
                title: "Supplier Management",
                description:
                    "Review supplier-related claims and defective parts.",
                links: [
                    {
                        label: "Supplier Claims & Defective-Part Returns",
                        path: "/supplier-claims",
                    },
                ],
            },
        ],
    },

    "Delivery Staff": {
        description:
            "Access your assigned device pickup, delivery, and collection workspace.",

        primaryAction: {
            label: "Open Delivery Workspace",
            path: "/device-transport",
        },

        cards: [
            {
                icon: "deliveryQueue",
                title: "Pickup & Delivery Tasks",
                description:
                    "Access your device transport workspace.",
                path: "/device-transport",
            },
            {
                icon: "dispatchTracking",
                title: "Dispatch Tracking",
                description:
                    "Access device dispatch and delivery activities.",
                path: "/device-transport",
            },
        ],

        groups: [
            {
                title: "Delivery Operations",
                description:
                    "Manage device pickup, delivery, and collection activities.",
                links: [
                    {
                        label: "My Delivery Tasks",
                        path: "/device-transport",
                    },
                ],
            },
        ],
    },

    Admin: {
        description:
            "Access and oversee RepairLoop's operational, financial, procurement, and customer service workspaces.",

        primaryAction: {
            label: "View Operations Report",
            path: "/reports/operations",
        },

        cards: [
            {
                icon: "adminOverview",
                title: "Repair Operations",
                description:
                    "Access repair intake, execution, and rework.",
                path: "/repairs/intake",
            },
            {
                icon: "stockMonitoring",
                title: "Inventory Management",
                description:
                    "Access spare-part and procurement management.",
                path: "/inventory",
            },
            {
                icon: "invoiceManagement",
                title: "Finance Management",
                description:
                    "Access invoices and payment records.",
                path: "/invoices",
            },
            {
                icon: "operationsReports",
                title: "Operations Reports",
                description:
                    "Review operational and cost reports.",
                path: "/reports/operations",
            },
        ],

        groups: [
            {
                title: "Repair & Warranty Operations",
                description:
                    "Access the repair lifecycle and warranty workspaces.",
                links: [
                    {
                        label: "Repair Intake & Assessment",
                        path: "/repairs/intake",
                    },
                    {
                        label: "Repair Execution",
                        path: "/repairs/execution",
                    },
                    {
                        label: "Rework Management",
                        path: "/repairs/rework",
                    },
                    {
                        label: "Repair Warranty Claims",
                        path: "/repair-warranty",
                    },
                ],
            },
            {
                title: "Inventory & Procurement",
                description:
                    "Access inventory, purchasing, and supplier operations.",
                links: [
                    {
                        label: "Spare-Part Inventory",
                        path: "/inventory",
                    },
                    {
                        label: "Supplier Quotation Comparison",
                        path: "/suppliers",
                    },
                    {
                        label: "Purchase Orders",
                        path: "/purchase-orders",
                    },
                    {
                        label: "Supplier Claims",
                        path: "/supplier-claims",
                    },
                    {
                        label: "Stock Replenishment Planning",
                        path: "/replenishment-plans",
                    },
                ],
            },
            {
                title: "Finance & Customer Services",
                description:
                    "Access financial records and customer service operations.",
                links: [
                    {
                        label: "Loan Device Management",
                        path: "/loan-administration",
                    },
                    {
                        label: "Invoices",
                        path: "/invoices",
                    },
                    {
                        label: "Payments",
                        path: "/payments",
                    },
                    {
                        label: "Service Appointments",
                        path: "/appointments",
                    },
                    {
                        label: "Complaints & Disputes",
                        path: "/complaints",
                    },
                    {
                        label: "Pickup & Delivery Management",
                        path: "/device-transport",
                    },
                    {
                        label: "Operations Reports",
                        path: "/reports/operations",
                    },
                ],
            },
        ],
    },
};

const getRoleActionIcon = (path) => {
    const icons = {
        "/repairs/intake": "assignedRepair",
        "/repairs/execution": "technicianWorkspace",
        "/repairs/rework": "repairInspection",
        "/repair-warranty": "warrantyManagement",
        "/inventory": "stockMonitoring",
        "/suppliers": "supplierReview",
        "/purchase-orders": "purchaseManagement",
        "/supplier-claims": "supplierReview",
        "/replenishment-plans": "partsAvailability",
        "/loan-administration": "loanManagement",
        "/invoices": "invoiceManagement",
        "/payments": "paymentManagement",
        "/appointments": "appointmentManagement",
        "/complaints": "complaintResolution",
        "/device-transport": "deliveryQueue",
        "/reports/operations": "operationsReports",
    };

    return icons[path] || "managerOverview";
};


const getTransportDate = (task) =>
    task?.scheduledAt ||
    task?.scheduledDate ||
    task?.pickup?.scheduledAt ||
    task?.delivery?.scheduledAt ||
    task?.pickupDate ||
    task?.deliveryDate ||
    task?.pickup?.date ||
    task?.delivery?.date ||
    null;

const getTransportTaskName = (task, index) =>
    task?.taskNumber ||
    task?.transportNumber ||
    task?.caseNumber ||
    task?.repairCase?.caseNumber ||
    `Delivery Task ${index + 1}`;

const getInventoryPartName = (part) =>
    part?.name ||
    part?.partName ||
    part?.description ||
    part?.partCode ||
    "Spare part";

function LiveStatCard({ title, value, description, icon, path }) {
    return (
        <Link
            to={path}
            className="customer-stat-card role-dashboard-card"
        >
            <div className="customer-stat-heading">
                <div className="role-dashboard-card-icon">
                    <DashboardIcon
                        name={icon}
                        className="role-dashboard-icon"
                    />
                </div>

                <span className="customer-stat-title">{title}</span>
            </div>

            <strong className="customer-stat-value">{value}</strong>

            <small className="customer-stat-description">
                {description}
            </small>
        </Link>
    );
}

function LiveWorkspaceOverview({ role, session }) {
    const [data, setData] = useState({
        loading: true,
        errors: [],
        cases: [],
        appointments: [],
        totalParts: 0,
        lowStockParts: [],
        lowStockCount: 0,
        outOfStockCount: 0,
        deliveryTasks: [],
        totalDeliveryTasks: 0,
    });

    const appointmentApi = useMemo(
        () => createAppointmentService(session?.token),
        [session?.token]
    );

    const inventoryApi = useMemo(
        () => createInventoryService(session?.token),
        [session?.token]
    );

    useEffect(() => {
        let cancelled = false;

        const loadOverview = async () => {
            setData((previous) => ({
                ...previous,
                loading: true,
                errors: [],
            }));

            const errors = [];
            const updates = {};

            try {
                // TECHNICIAN: assigned repair cases and appointments.
                if (role === "Technician") {
                    const results = await Promise.allSettled([
                        caseRequest("/cases"),
                        appointmentApi.listAppointments({
                            page: 1,
                            limit: 50,
                        }),
                    ]);

                    if (results[0].status === "fulfilled") {
                        updates.cases = getArray(
                            results[0].value,
                            "cases"
                        );
                    } else {
                        errors.push("Assigned repair cases");
                    }

                    if (results[1].status === "fulfilled") {
                        updates.appointments = getArray(
                            results[1].value,
                            "appointments"
                        );
                    } else {
                        errors.push("Appointments");
                    }
                }

                // INVENTORY OFFICER: total stock and stock alerts.
                if (role === "Inventory Officer") {
                    const results = await Promise.allSettled([
                        inventoryApi.listParts({
                            page: 1,
                            limit: 20,
                        }),
                        inventoryApi.listParts({
                            page: 1,
                            limit: 20,
                            lowStock: true,
                        }),
                    ]);

                    if (results[0].status === "fulfilled") {
                        const inventoryResult =
                            results[0].value?.data ||
                            results[0].value;

                        const inventoryParts = getArray(
                            inventoryResult,
                            "parts"
                        );

                        updates.totalParts =
                            Number(
                                inventoryResult?.pagination?.total ??
                                inventoryResult?.total
                            ) || inventoryParts.length;
                    } else {
                        errors.push("Inventory records");
                    }

                    if (results[1].status === "fulfilled") {
                        const lowStockResult =
                            results[1].value?.data ||
                            results[1].value;

                        let allLowStockParts = getArray(
                            lowStockResult,
                            "parts"
                        );

                        const totalPages = Math.max(
                            1,
                            Number(lowStockResult?.pagination?.pages) || 1
                        );

                        // Fetch remaining low-stock pages so the
                        // out-of-stock count is not limited to page one.
                        if (totalPages > 1) {
                            const remainingPages = await Promise.all(
                                Array.from(
                                    { length: totalPages - 1 },
                                    (_, index) =>
                                        inventoryApi.listParts({
                                            page: index + 2,
                                            limit: 20,
                                            lowStock: true,
                                        })
                                )
                            );

                            remainingPages.forEach((result) => {
                                const pageData =
                                    result?.data || result;

                                allLowStockParts = [
                                    ...allLowStockParts,
                                    ...getArray(pageData, "parts"),
                                ];
                            });
                        }

                        updates.lowStockParts = allLowStockParts;

                        updates.lowStockCount =
                            Number(
                                lowStockResult?.pagination?.total ??
                                lowStockResult?.total
                            ) || allLowStockParts.length;

                        updates.outOfStockCount =
                            allLowStockParts.filter(
                                (part) =>
                                    part.isOutOfStock === true ||
                                    Number(part.availableQuantity) <= 0
                            ).length;
                    } else {
                        errors.push("Low-stock information");
                    }
                }

                // DELIVERY STAFF: assigned transport tasks.
                if (role === "Delivery Staff") {
                    const firstResponse = await API.get("/transport", {
                        params: {
                            page: 1,
                            limit: 50,
                            status: "All",
                        },
                    });

                    const firstPage =
                        firstResponse?.data || firstResponse;

                    let allTasks = getArray(firstPage, "tasks");

                    const totalTasks =
                        Number(firstPage?.total) ||
                        Number(firstPage?.pagination?.total) ||
                        allTasks.length;

                    const totalPages = Math.max(
                        1,
                        Number(firstPage?.pagination?.pages) ||
                        Math.ceil(totalTasks / 50)
                    );

                    if (totalPages > 1) {
                        const remainingPages = await Promise.all(
                            Array.from(
                                { length: totalPages - 1 },
                                (_, index) =>
                                    API.get("/transport", {
                                        params: {
                                            page: index + 2,
                                            limit: 50,
                                            status: "All",
                                        },
                                    })
                            )
                        );

                        remainingPages.forEach((response) => {
                            const pageData =
                                response?.data || response;

                            allTasks = [
                                ...allTasks,
                                ...getArray(pageData, "tasks"),
                            ];
                        });
                    }

                    updates.deliveryTasks = allTasks;
                    updates.totalDeliveryTasks = totalTasks;
                }
            } catch (error) {
                errors.push(
                    error.message || "Live workspace information"
                );
            }

            if (!cancelled) {
                setData((previous) => ({
                    ...previous,
                    ...updates,
                    errors,
                    loading: false,
                }));
            }
        };

        if (
            ["Technician", "Inventory Officer", "Delivery Staff"].includes(
                role
            )
        ) {
            loadOverview();
        }

        return () => {
            cancelled = true;
        };
    }, [role, appointmentApi, inventoryApi]);

    if (
        !["Technician", "Inventory Officer", "Delivery Staff"].includes(
            role
        )
    ) {
        return null;
    }

    const now = Date.now();

    const activeCases = data.cases.filter((item) => {
        const status = String(item.status || "").toLowerCase();

        return ![
            "completed",
            "delivered",
            "cancelled",
            "rejected",
            "closed",
        ].includes(status);
    });

    const upcomingAppointments = data.appointments
        .filter((appointment) => {
            const status = String(
                appointment.status || ""
            ).toUpperCase();

            const date = getAppointmentDate(appointment);

            return (
                status === "BOOKED" &&
                date &&
                new Date(date).getTime() >= now
            );
        })
        .sort(
            (a, b) =>
                new Date(getAppointmentDate(a)) -
                new Date(getAppointmentDate(b))
        );

    const pendingDeliveries = data.deliveryTasks.filter(
        (task) =>
            String(task.status || "").toLowerCase() === "pending"
    );

    const upcomingDeliveries = pendingDeliveries
        .filter((task) => {
            const date = getTransportDate(task);

            return date && new Date(date).getTime() >= now;
        })
        .sort((a, b) => {
            const dateA = getTransportDate(a);
            const dateB = getTransportDate(b);

            return new Date(dateA) - new Date(dateB);
        });

    const inventoryAlerts = [...data.lowStockParts]
        .sort(
            (a, b) =>
                Number(a.availableQuantity || 0) -
                Number(b.availableQuantity || 0)
        )
        .slice(0, 4);

    return (
        <section className="role-dashboard-live-overview">
            <div className="customer-panel">
                <div className="customer-panel-heading">
                    <div>
                        <h2>Live Workspace Overview</h2>
                        <p>
                            Current operational information from your
                            assigned workspace.
                        </p>
                    </div>
                </div>

                {data.errors.length > 0 && (
                    <div
                        className="customer-dashboard-error"
                        role="alert"
                    >
                        Some information could not be loaded:
                        {" "}{data.errors.join(", ")}.
                    </div>
                )}

                {role === "Technician" && (
                    <>
                        <div className="customer-stats-grid">
                            <LiveStatCard
                                title="Active Repair Cases"
                                value={
                                    data.loading
                                        ? "—"
                                        : activeCases.length
                                }
                                description="Your accessible repair assignments"
                                icon="assignedRepair"
                                path="/repairs/intake"
                            />

                            <LiveStatCard
                                title="Upcoming Appointments"
                                value={
                                    data.loading
                                        ? "—"
                                        : upcomingAppointments.length
                                }
                                description="Confirmed future appointments"
                                icon="appointmentManagement"
                                path="/appointments"
                            />
                        </div>

                        <div className="customer-panel-heading">
                            <div>
                                <h2>Upcoming Appointments</h2>
                                <p>
                                    Your next confirmed service appointments.
                                </p>
                            </div>

                            <Link
                                to="/appointments"
                                className="customer-text-action"
                            >
                                View all
                            </Link>
                        </div>

                        {data.loading ? (
                            <p className="customer-dashboard-empty">
                                Loading appointments...
                            </p>
                        ) : upcomingAppointments.length === 0 ? (
                            <p className="customer-dashboard-empty">
                                No upcoming appointments.
                            </p>
                        ) : (
                            upcomingAppointments.slice(0, 4).map(
                                (appointment) => (
                                    <div
                                        className="customer-upcoming-item"
                                        key={appointment._id}
                                    >
                                        <strong>
                                            {appointment.serviceType?.name ||
                                                appointment.service?.name ||
                                                appointment.serviceName ||
                                                "Repair service"}
                                        </strong>

                                        <p>
                                            {formatDateTime(
                                                getAppointmentDate(
                                                    appointment
                                                )
                                            )}
                                        </p>

                                        <small>
                                            {appointment.status || "BOOKED"}
                                        </small>
                                    </div>
                                )
                            )
                        )}
                    </>
                )}

                {role === "Inventory Officer" && (
                    <>
                        <div className="customer-stats-grid">
                            <LiveStatCard
                                title="Total Spare Parts"
                                value={
                                    data.loading
                                        ? "—"
                                        : data.totalParts
                                }
                                description="Parts in the inventory"
                                icon="stockMonitoring"
                                path="/inventory"
                            />

                            <LiveStatCard
                                title="Low-Stock Alerts"
                                value={
                                    data.loading
                                        ? "—"
                                        : data.lowStockCount
                                }
                                description="Parts requiring stock attention"
                                icon="partsAvailability"
                                path="/inventory"
                            />

                            <LiveStatCard
                                title="Out of Stock"
                                value={
                                    data.loading
                                        ? "—"
                                        : data.outOfStockCount
                                }
                                description="Parts with no available quantity"
                                icon="inventory"
                                path="/inventory"
                            />
                        </div>

                        <div className="customer-panel-heading">
                            <div>
                                <h2>Stock Attention Required</h2>
                                <p>
                                    Parts with the lowest available quantities.
                                </p>
                            </div>

                            <Link
                                to="/inventory"
                                className="customer-text-action"
                            >
                                View inventory
                            </Link>
                        </div>

                        {data.loading ? (
                            <p className="customer-dashboard-empty">
                                Loading inventory...
                            </p>
                        ) : inventoryAlerts.length === 0 ? (
                            <p className="customer-dashboard-empty">
                                No low-stock parts found.
                            </p>
                        ) : (
                            inventoryAlerts.map((part) => (
                                <div
                                    className="customer-invoice-row"
                                    key={part._id || part.partCode}
                                >
                                    <div>
                                        <strong>
                                            {getInventoryPartName(part)}
                                        </strong>

                                        <small>
                                            {part.partCode || "Spare part"}
                                        </small>
                                    </div>

                                    <strong>
                                        {Number(
                                            part.availableQuantity || 0
                                        )}{" "}
                                        available
                                    </strong>
                                </div>
                            ))
                        )}
                    </>
                )}

                {role === "Delivery Staff" && (
                    <>
                        <div className="customer-stats-grid">
                            <LiveStatCard
                                title="Pending Delivery Tasks"
                                value={
                                    data.loading
                                        ? "—"
                                        : pendingDeliveries.length
                                }
                                description="Tasks awaiting completion"
                                icon="deliveryQueue"
                                path="/device-transport"
                            />

                            <LiveStatCard
                                title="Upcoming Deliveries"
                                value={
                                    data.loading
                                        ? "—"
                                        : upcomingDeliveries.length
                                }
                                description="Pending tasks with a future schedule"
                                icon="dispatchTracking"
                                path="/device-transport"
                            />
                        </div>

                        <div className="customer-panel-heading">
                            <div>
                                <h2>Upcoming Delivery Tasks</h2>
                                <p>
                                    Your pending delivery and pickup work.
                                </p>
                            </div>

                            <Link
                                to="/device-transport"
                                className="customer-text-action"
                            >
                                View all
                            </Link>
                        </div>

                        {data.loading ? (
                            <p className="customer-dashboard-empty">
                                Loading delivery tasks...
                            </p>
                        ) : pendingDeliveries.length === 0 ? (
                            <p className="customer-dashboard-empty">
                                No pending delivery tasks.
                            </p>
                        ) : (
                            (upcomingDeliveries.length > 0
                                ? upcomingDeliveries
                                : pendingDeliveries
                            )
                                .slice(0, 4)
                                .map((task, index) => (
                                    <div
                                        className="customer-upcoming-item"
                                        key={task._id || task.taskNumber || index}
                                    >
                                        <strong>
                                            {getTransportTaskName(task, index)}
                                        </strong>

                                        <p>
                                            {getTransportDate(task)
                                                ? formatDateTime(
                                                      getTransportDate(task)
                                                  )
                                                : "Schedule not available"}
                                        </p>

                                        <small>
                                            {task.status || "Pending"}
                                        </small>
                                    </div>
                                ))
                        )}
                    </>
                )}
            </div>
        </section>
    );
}

function RoleDashboard({ role, session }) {
    const config = roleDashboardConfig[role];
    const displayName = getDisplayName(session);

    if (!config) {
        return (
            <div className="customer-dashboard">
                <header className="customer-dashboard-header">
                    <div>
                        <h1>Welcome back, {displayName}!</h1>
                        <p>
                            Your account is signed in to RepairLoop.
                        </p>
                    </div>
                </header>

                <section className="customer-panel">
                    <h2>Dashboard unavailable</h2>
                    <p>
                        A dashboard has not been configured for this account
                        role.
                    </p>
                </section>
            </div>
        );
    }

    return (
        <div className="customer-dashboard">
            <header className="customer-dashboard-header">
                <div>
                    <h1>Welcome back, {displayName}!</h1>
                    <p>{config.description}</p>
                </div>

                <div className="customer-header-actions">
                    <Link
                        to={config.primaryAction.path}
                        className="customer-primary-action"
                    >
                        {config.primaryAction.label}
                    </Link>
                </div>
            </header>

            <section className="customer-stats-grid">
                {config.cards.map((card) => (
                    <Link
                        to={card.path}
                        className="customer-stat-card role-dashboard-card"
                        key={card.title}
                    >
                        <div className="customer-stat-heading">
                            <div className="role-dashboard-card-icon">
                                <DashboardIcon
                                    name={card.icon}
                                    className="role-dashboard-icon"
                                />
                            </div>

                            <span className="customer-stat-title">
                                {card.title}
                            </span>
                        </div>

                        <small className="customer-stat-description">
                            {card.description}
                        </small>
                    </Link>
                ))}
            </section>

            {["Manager", "Admin"].includes(role) ? (
                <ManagerAdminOverview role={role} />
            ) : (
                <LiveWorkspaceOverview
                    role={role}
                    session={session}
                />
            )}

            <section className="role-dashboard-workspaces">
                {config.groups.map((group) => (
                    <section
                        className="customer-panel quick-actions-panel role-dashboard-group"
                        key={group.title}
                    >
                        <div className="customer-panel-heading">
                            <div>
                                <h2>{group.title}</h2>
                                <p>{group.description}</p>
                            </div>
                        </div>

                        <div className="customer-quick-links">
                            {group.links.map((link) => (
                                <Link
                                    to={link.path}
                                    key={`${group.title}-${link.path}`}
                                >
                                    <DashboardIcon
                                        name={getRoleActionIcon(link.path)}
                                        className="role-dashboard-quick-icon"
                                    />

                                    {link.label}
                                </Link>
                            ))}
                        </div>
                    </section>
                ))}
            </section>
        </div>
    );
}

const DashboardPage = () => {
    const session = getSession();
    const role = session?.user?.role;

    if (role === "Customer") {
        return <CustomerDashboard session={session} />;
    }

    return (
        <RoleDashboard
            role={role}
            session={session}
        />
    );
};

export default DashboardPage;