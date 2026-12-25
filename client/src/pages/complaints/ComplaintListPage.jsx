import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "../../utils/authSession";
import { getComplaints } from "../../services/complaintService";
import ComplaintCreatePage from "./ComplaintCreatePage";
import ComplaintDetailsPage from "./ComplaintDetailsPage";
import SidebarIcon from "../../components/auth/dashboard/SidebarIcon";
import "../../styles/invoicing.css";
import "../../styles/f7-rebuild.css";
import "../../styles/complaints.css";

const STATUSES = [
    "Submitted",
    "Under Review",
    "Awaiting Customer",
    "Resolved",
    "Rejected",
];

const CATEGORIES = [
    "Service Delay",
    "Agreed Work",
    "Invoice Charge",
    "Other",
];

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

function getStatusClass(status) {
    return `f14-status-${String(status || "")
        .toLowerCase()
        .replace(/\s+/g, "-")}`;
}

function getRepairCaseLabel(repairCase) {
    if (!repairCase) return "—";

    return (
        repairCase.caseNumber ||
        repairCase.repairCaseNumber ||
        repairCase._id ||
        "Repair case"
    );
}

export default function ComplaintListPage() {
    const role = getSession()?.user?.role;
    const isCustomer = role === "Customer";

    const [complaints, setComplaints] = useState([]);
    const [statusFilter, setStatusFilter] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [selectedComplaintId, setSelectedComplaintId] = useState("");
    const [createOpen, setCreateOpen] = useState(false);

    const loadComplaints = useCallback(async (showRefresh = false) => {
        if (showRefresh) {
            setRefreshing(true);
        } else {
            setLoading(true);
        }

        setError("");

        try {
            const filters = {};

            if (statusFilter) filters.status = statusFilter;
            if (categoryFilter) filters.category = categoryFilter;

            const response = await getComplaints(filters);

            setComplaints(
                Array.isArray(response?.complaints)
                    ? response.complaints
                    : Array.isArray(response?.data?.complaints)
                        ? response.data.complaints
                        : []
            );
        } catch (err) {
            setError(
                err?.message || "Unable to load complaints. Please try again."
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [statusFilter, categoryFilter]);

    useEffect(() => {
        loadComplaints();
    }, [loadComplaints]);

    const summary = useMemo(() => ({
        total: complaints.length,
        submitted: complaints.filter(
            (item) => item.status === "Submitted"
        ).length,
        underReview: complaints.filter(
            (item) => item.status === "Under Review"
        ).length,
        awaitingCustomer: complaints.filter(
            (item) => item.status === "Awaiting Customer"
        ).length,
        resolved: complaints.filter(
            (item) => item.status === "Resolved"
        ).length,
    }), [complaints]);

    const stats = [
        {
            title: "Total Complaints",
            value: summary.total,
            description: "All recorded complaints",
            icon: "complaints",
        },
        {
            title: "Submitted",
            value: summary.submitted,
            description: "Waiting for review",
            icon: "intakeAssessment",
        },
        {
            title: "Under Review",
            value: summary.underReview,
            description: "Currently being investigated",
            icon: "repairInspection",
        },
        {
            title: "Awaiting Customer",
            value: summary.awaitingCustomer,
            description: "Customer response required",
            icon: "appointment",
        },
        {
            title: "Resolved",
            value: summary.resolved,
            description: "Successfully resolved",
            icon: "complaintResolution",
        },
    ];

    const closeCreate = () => setCreateOpen(false);
    const closeDetails = () => setSelectedComplaintId("");

    const handleCreated = async () => {
        setCreateOpen(false);
        setStatusFilter("");
        setCategoryFilter("");
        await loadComplaints();
    };

    const handleComplaintUpdated = async () => {
        await loadComplaints(true);
    };

    return (
        <div className="farah-intake admin-intake repair-page f7-finance-page f14-page">
            <header className="intake-page-header f14-page-header">
                <div>
                    <p className="intake-eyebrow">
                        {isCustomer ? "CUSTOMER SUPPORT" : "SERVICE MANAGEMENT"}
                    </p>

                    <h1>
                        {isCustomer ? "My Complaints" : "Complaints & Disputes"}
                    </h1>

                    <p>
                        {isCustomer
                            ? "Submit and track concerns about your repair services, work, or invoices."
                            : "Review customer complaints, investigate disputes, and manage resolutions."}
                    </p>
                </div>

                {isCustomer && (
                    <div className="f14-header-actions">
                        <button
                            type="button"
                            className="warranty-primary-action"
                            onClick={() => setCreateOpen(true)}
                        >
                            Submit a Complaint
                        </button>
                    </div>
                )}
            </header>

            <section className="customer-stats-grid f14-stats-grid">
                {stats.map((stat) => (
                    <article
                        className="customer-stat-card role-dashboard-card"
                        key={stat.title}
                    >
                        <div className="customer-stat-heading">
                            <div className="role-dashboard-card-icon">
                                <SidebarIcon name={stat.icon} className="customer-stat-icon" />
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
                    </article>
                ))}
            </section>

            <section className="customer-panel f14-records-panel">
                <div className="customer-panel-heading">
                    <div>
                        <h2>
                            {isCustomer
                                ? "Your Complaint History"
                                : "Complaint Records"}
                        </h2>
                        <p>
                            Track complaint progress and review case details.
                        </p>
                    </div>

                    <span className="warranty-total-count">
                        {complaints.length} record(s)
                    </span>
                </div>

                <div className="warranty-claims-toolbar f14-claims-toolbar">
                    <div className="f14-filter-controls">
                        <label className="warranty-field">
                            <span>Status</span>
                            <select
                                value={statusFilter}
                                onChange={(event) =>
                                    setStatusFilter(event.target.value)
                                }
                                disabled={loading || refreshing}
                            >
                                <option value="">All statuses</option>
                                {STATUSES.map((status) => (
                                    <option key={status} value={status}>
                                        {status}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="warranty-field">
                            <span>Category</span>
                            <select
                                value={categoryFilter}
                                onChange={(event) =>
                                    setCategoryFilter(event.target.value)
                                }
                                disabled={loading || refreshing}
                            >
                                <option value="">All categories</option>
                                {CATEGORIES.map((category) => (
                                    <option key={category} value={category}>
                                        {category}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>

                    <button
                        type="button"
                        className="manager-refresh-button"
                        onClick={() => loadComplaints(true)}
                        disabled={loading || refreshing}
                    >
                        {refreshing ? "Refreshing…" : "Refresh"}
                    </button>
                </div>

                {error && (
                    <div className="warranty-alert warranty-alert-error" role="alert">
                        {error}
                    </div>
                )}

                {loading ? (
                    <div className="warranty-loading">
                        <span className="warranty-loader" />
                        Loading complaints…
                    </div>
                ) : complaints.length === 0 ? (
                    <div className="customer-dashboard-empty f14-empty-state">
                        <h3>No complaints found</h3>
                        <p>
                            {statusFilter || categoryFilter
                                ? "Try changing your filters."
                                : isCustomer
                                    ? "You have not submitted any complaints yet."
                                    : "There are currently no complaints to review."}
                        </p>

                        {isCustomer && !statusFilter && !categoryFilter && (
                            <button
                                type="button"
                                className="warranty-primary-action"
                                onClick={() => setCreateOpen(true)}
                            >
                                Submit Your First Complaint
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="warranty-table-wrap">
                        <table className="warranty-table f14-complaints-table">
                            <thead>
                                <tr>
                                    <th>Complaint</th>
                                    {!isCustomer && <th>Customer</th>}
                                    <th>Repair Case</th>
                                    <th>Category</th>
                                    <th>Submitted</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                {complaints.map((complaint) => (
                                    <tr key={complaint._id}>
                                        <td>
                                            <strong className="f14-complaint-number">
                                                {complaint.complaintNumber || "Complaint"}
                                            </strong>
                                            <span className="f14-table-subtitle">
                                                {complaint.subject}
                                            </span>
                                        </td>

                                        {!isCustomer && (
                                            <td>
                                                {complaint.customer?.fullName ||
                                                    complaint.customer?.name ||
                                                    complaint.customer?.email ||
                                                    "Customer"}
                                            </td>
                                        )}

                                        <td>
                                            {getRepairCaseLabel(complaint.repairCase)}
                                        </td>

                                        <td>{complaint.category}</td>

                                        <td>{formatDate(complaint.createdAt)}</td>

                                        <td>
                                            <span
                                                className={`warranty-status ${getStatusClass(
                                                    complaint.status
                                                )}`}
                                            >
                                                {complaint.status}
                                            </span>
                                        </td>

                                        <td>
                                            <button
                                                type="button"
                                                className="warranty-view-details"
                                                onClick={() =>
                                                    setSelectedComplaintId(complaint._id)
                                                }
                                            >
                                                View Details
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {createOpen && (
                <ComplaintCreatePage
                    isModal
                    onClose={closeCreate}
                    onCreated={handleCreated}
                />
            )}

            {selectedComplaintId && (
                <ComplaintDetailsPage
                    complaintId={selectedComplaintId}
                    isModal
                    onClose={closeDetails}
                    onUpdated={handleComplaintUpdated}
                />
            )}
        </div>
    );
}