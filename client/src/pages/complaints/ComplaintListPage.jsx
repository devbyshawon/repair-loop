import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getSession } from "../../utils/authSession";
import { getComplaints } from "../../services/complaintService";
import "../../styles/invoicing.css";
import "../../styles/f7-rebuild.css";
import "../../styles/complaints.css";

const STATUSES = ["Submitted", "Under Review", "Awaiting Customer",
    "Resolved", "Rejected"];

const CATEGORIES = ["Service Delay", "Agreed Work", "Invoice Charge", "Other"];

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
    const session = getSession();
    const role = session?.user?.role;
    const isCustomer = role === "Customer";

    const [complaints, setComplaints] = useState([]);
    const [statusFilter, setStatusFilter] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");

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

    const summary = useMemo(() => {
        return {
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
        };
    }, [complaints]);

    return (
        <div className="farah-intake admin-intake repair-page f7-finance-page f14-page">
            <header className="intake-page-header">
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

                <div className="f14-header-actions">
                    <button
                        type="button"
                        className="repair-refresh-btn"
                        onClick={() => loadComplaints(true)}
                        disabled={loading || refreshing}
                    >
                        {refreshing ? "Refreshing..." : "Refresh"}
                    </button>

                    {isCustomer && (
                        <Link
                            to="/complaints/new"
                            className="repair-primary-btn"
                        >
                            Submit a Complaint
                        </Link>
                    )}
                </div>
            </header>

            <section className="intake-stats">
                <article className="intake-stat-card">
                    <span>Total Complaints</span>
                    <strong>{summary.total}</strong>
                </article>

                <article className="intake-stat-card">
                    <span>Submitted</span>
                    <strong>{summary.submitted}</strong>
                </article>

                <article className="intake-stat-card">
                    <span>Under Review</span>
                    <strong>{summary.underReview}</strong>
                </article>

                <article className="intake-stat-card">
                    <span>Awaiting Customer</span>
                    <strong>{summary.awaitingCustomer}</strong>
                </article>

                <article className="intake-stat-card">
                    <span>Resolved</span>
                    <strong>{summary.resolved}</strong>
                </article>
            </section>

            <section className="intake-section repair-list-section">
                <div className="intake-section-heading">
                    <div>
                        <h2>
                            {isCustomer ? "Your Complaint History" : "Complaint Records"}
                        </h2>
                        <p>
                            Track complaint progress and review case details.
                        </p>
                    </div>

                    <span className="repair-record-count">
                        {complaints.length} records
                    </span>
                </div>

                <div className="f14-filter-row">
                    <label>
                        <span>Status</span>
                        <select
                            value={statusFilter}
                            onChange={(event) =>
                                setStatusFilter(event.target.value)
                            }
                        >
                            <option value="">All statuses</option>
                            {STATUSES.map((status) => (
                                <option key={status} value={status}>
                                    {status}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label>
                        <span>Category</span>
                        <select
                            value={categoryFilter}
                            onChange={(event) =>
                                setCategoryFilter(event.target.value)
                            }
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

                {error && (
                    <div className="repair-alert" role="alert">
                        {error}
                    </div>
                )}

                {loading ? (
                    <div className="f14-feedback">
                        Loading complaints...
                    </div>
                ) : complaints.length === 0 ? (
                    <div className="repair-empty">
                        <h3>No complaints found</h3>
                        <p>
                            {statusFilter || categoryFilter
                                ? "Try changing your filters."
                                : isCustomer
                                    ? "You have not submitted any complaints yet."
                                    : "There are currently no complaints to review."}
                        </p>

                        {isCustomer &&
                            !statusFilter &&
                            !categoryFilter && (
                                <Link
                                    to="/complaints/new"
                                    className="repair-primary-btn"
                                >
                                    Submit Your First Complaint
                                </Link>
                            )}
                    </div>
                ) : (
                    <div className="repair-table-wrapper">
                        <table className="repair-table f7-data-table">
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
                                            <div className="repair-table-primary">
                                                {complaint.complaintNumber}
                                            </div>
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
                                            {getRepairCaseLabel(
                                                complaint.repairCase
                                            )}
                                        </td>

                                        <td>{complaint.category}</td>

                                        <td>{formatDate(complaint.createdAt)}</td>

                                        <td>
                                            <span
                                                className={`intake-status ${getStatusClass(
                                                    complaint.status
                                                )}`}
                                            >
                                                {complaint.status}
                                            </span>
                                        </td>

                                        <td>
                                            <Link
                                                to={`/complaints/${complaint._id}`}
                                                className="repair-table-action"
                                            >
                                                View Details
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}