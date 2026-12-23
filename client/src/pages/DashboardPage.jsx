import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { getSession } from "../utils/authSession";
import LoanDashboardLinks from "../features/loan-devices/LoanDashboardLinks";
import { caseRequest } from "../services/intakeService";
import { getComplaints } from "../services/complaintService";
import { createAppointmentService } from "../services/appointmentService";
import {
    getInvoices,
    formatBDT,
    formatInvoiceDate,
} from "../services/invoicingService";

const dashboardTitles = {
    Customer: "Customer Dashboard",
    Manager: "Manager Dashboard",
    Technician: "Technician Dashboard",
    "Inventory Officer": "Inventory Officer Dashboard",
    "Delivery Staff": "Delivery Staff Dashboard",
    Admin: "Admin Dashboard",
};

const getArray = (result, key) => {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.[key])) return result[key];
    if (Array.isArray(result?.data)) return result.data;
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
    if (!value) return "Date not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Date not available";

    return new Intl.DateTimeFormat("en-BD", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Dhaka",
    }).format(date);
};

const getDeviceName = (repairCase) => {
    const device = repairCase?.device || {};

    return [
        device.brand,
        device.model,
        device.category,
    ]
        .filter(Boolean)
        .join(" ") || "Repair request";
};

const getStatusClass = (status) =>
    `repair-status repair-status-${String(status || "pending")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}`;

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
                appointmentApi.listAppointments({
                    page: 1,
                    limit: 50,
                }),
                getInvoices(),
                getComplaints(),
            ]);

            if (cancelled) return;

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
                setInvoices(getArray(results[2].value, "invoices"));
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

        return () => {
            cancelled = true;
        };
    }, [appointmentApi]);

    const activeRepairs = cases.filter((item) => {
        const status = String(item.status || "").toLowerCase();

        return ![
            "completed",
            "delivered",
            "cancelled",
            "rejected",
            "closed",
        ].includes(status);
    });

    const upcomingAppointments = appointments
        .filter((appointment) => {
            const status = String(appointment.status || "").toUpperCase();
            const date = getAppointmentDate(appointment);

            return (
                status === "BOOKED" &&
                date &&
                new Date(date).getTime() >= Date.now()
            );
        })
        .sort(
            (a, b) =>
                new Date(getAppointmentDate(a)) -
                new Date(getAppointmentDate(b))
        );

    const unpaidInvoices = invoices.filter(
        (invoice) => Number(invoice.outstandingAmountPaisa || 0) > 0
    );

    const outstandingBalance = unpaidInvoices.reduce(
        (total, invoice) =>
            total + Number(invoice.outstandingAmountPaisa || 0),
        0
    );

    const openComplaints = complaints.filter((complaint) => {
        const status = String(complaint.status || "").toLowerCase();

        return ![
            "resolved",
            "closed",
            "rejected",
            "completed",
        ].includes(status);
    });

    const recentCases = [...cases]
        .sort(
            (a, b) =>
                new Date(b.createdAt || 0) -
                new Date(a.createdAt || 0)
        )
        .slice(0, 5);

    const customerName =
        session?.user?.fullName ||
        session?.user?.name ||
        session?.user?.email?.split("@")[0] ||
        "there";

    return (
        <main className="customer-dashboard">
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
                        + Submit a Repair Request
                    </Link>
                </div>
            </header>

            {loadErrors.length > 0 && (
                <div className="customer-dashboard-error" role="alert">
                    Some dashboard information could not be loaded:
                    {" "}{loadErrors.join(", ")}.
                    You can still access those sections from the links below.
                </div>
            )}

            <section className="customer-stats-grid">
                <article className="customer-stat-card">
                    <span className="customer-placeholder-icon">🔧</span>
                    <span>Active Repairs</span>
                    <strong>{loading ? "—" : activeRepairs.length}</strong>
                    <small>Currently in progress</small>
                </article>

                <article className="customer-stat-card">
                    <span className="customer-placeholder-icon">📅</span>
                    <span>Upcoming Appointments</span>
                    <strong>
                        {loading ? "—" : upcomingAppointments.length}
                    </strong>
                    <small>Confirmed bookings</small>
                </article>

                <article className="customer-stat-card">
                    <span className="customer-placeholder-icon">৳</span>
                    <span>Unpaid Invoices</span>
                    <strong>
                        {loading ? "—" : unpaidInvoices.length}
                    </strong>
                    <small>{formatBDT(outstandingBalance)} outstanding</small>
                </article>

                <article className="customer-stat-card">
                    <span className="customer-placeholder-icon">💬</span>
                    <span>Open Complaints</span>
                    <strong>{loading ? "—" : openComplaints.length}</strong>
                    <small>Awaiting resolution</small>
                </article>
            </section>

            <section className="customer-dashboard-content">
                <div className="customer-dashboard-main-column">
                    <section className="customer-panel">
                        <div className="customer-panel-heading">
                            <div>
                                <h2>Recent Repair Requests</h2>
                                <p>Track the progress of your devices.</p>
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
                                                    <strong>
                                                        {item.caseNumber ||
                                                            "Repair request"}
                                                    </strong>
                                                </td>
                                                <td>{getDeviceName(item)}</td>
                                                <td>
                                                    <span
                                                        className={getStatusClass(
                                                            item.status
                                                        )}
                                                    >
                                                        {item.status || "Pending"}
                                                    </span>
                                                </td>
                                                <td>
                                                    {formatInvoiceDate(
                                                        item.createdAt
                                                    )}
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
                                <p>Your outstanding repair payments.</p>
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
                                    {loading ? "—" : formatBDT(outstandingBalance)}
                                </strong>
                            </div>

                            <div>
                                <span>Unpaid Invoices</span>
                                <strong>
                                    {loading ? "—" : unpaidInvoices.length}
                                </strong>
                            </div>
                        </div>

                        {unpaidInvoices.slice(0, 3).map((invoice) => (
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
                                    {formatBDT(invoice.outstandingAmountPaisa)}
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
                        <div className="customer-panel-heading">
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
                            upcomingAppointments.slice(0, 3).map((appointment) => {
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
                                                getAppointmentDate(appointment)
                                            )}
                                        </p>
                                        <small>
                                            {appointment.status || "BOOKED"}
                                        </small>
                                    </div>
                                );
                            })
                        )}
                    </section>

                    <section className="customer-panel quick-actions-panel">
                        <h2>Quick Actions</h2>

                        <div className="customer-quick-links">
                            <Link to="/repairs/intake">
                                <span>＋</span>
                                Submit Repair Request
                            </Link>

                            <Link to="/appointments">
                                <span>▦</span>
                                Book an Appointment
                            </Link>

                            <Link to="/invoices">
                                <span>৳</span>
                                My Repair Invoices
                            </Link>

                            <Link to="/complaints">
                                <span>◉</span>
                                My Complaints
                            </Link>

                            <Link to="/cost-comparison">
                                <span>⇄</span>
                                Compare Repair Costs
                            </Link>

                            <Link to="/device-transport">
                                <span>⌁</span>
                                My Deliveries
                            </Link>

                            <Link to="/loan-devices">
                                <span>▣</span>
                                Temporary Device Lending
                            </Link>

                            <Link to="/repairs/execution">
                                <span>⚙</span>
                                Repair Execution
                            </Link>
                            <Link to="/repair-warranty">
                                <span>⌁</span>
                                Warranty Support
                            </Link>
                        </div>
                    </section>
                </aside>
            </section>

            <LoanDashboardLinks role="Customer" />
        </main>
    );
}

const DashboardPage = () => {
    const session = getSession();
    const role = session?.user?.role;

    if (role === "Customer") {
        return <CustomerDashboard session={session} />;
    }

    return (
        <div>
            <h1>Welcome to RepairLoop!</h1>

            {["Customer", "Manager", "Technician", "Admin"].includes(role) && (
                <>
                    <p>
                        <Link to="/repairs/execution">Repair execution</Link>
                    </p>
                    <p>
                        <Link to="/repair-warranty">Warranty claims and follow-up</Link>
                    </p>
                </>
            )}

            <h2>{dashboardTitles[role] || "Dashboard"}</h2>
            <p>You have successfully logged in.</p>

            <LoanDashboardLinks role={role} />

            {["Inventory Officer", "Manager", "Admin"].includes(role) && (
                <p>
                    <Link to="/replenishment-plans">
                        Stock Replenishment Planning
                    </Link>
                </p>
            )}


            {role === "Customer" && (
                <p>
                    <Link to="/cost-comparison">
                        Compare repair and replacement costs
                    </Link>
                </p>
            )}

            {["Customer", "Manager", "Admin", "Delivery Staff"].includes(role) && (
                <p>
                    <Link to="/device-transport">
                        Device pickup and delivery
                    </Link>
                </p>
            )}

            {["Manager", "Admin"].includes(role) && (
                <p>
                    <Link to="/reports/operations">
                        Repair operations &amp; costs
                    </Link>
                </p>
            )}
        </div>
    );
};

export default DashboardPage;