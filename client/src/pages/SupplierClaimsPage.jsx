import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import CreateSupplierClaimDialog from "../components/CreateSupplierClaimDialog";
import SupplierClaimDetailsDialog from "../components/SupplierClaimDetailsDialog";
import SidebarIcon from "../components/auth/dashboard/SidebarIcon";

import { getSession } from "../utils/authSession";
import { createSupplierClaimService } from "../services/supplierClaimService";

import {
    claimErrorMessage,
    claimLabel,
    formatClaimDate,
} from "../utils/supplierClaimUtils";

import "../styles/repair-warranty.css";
import "../styles/supplier-claims-redesign.css";

const PAGE_SIZE = 10;

const statusClass = {
    OPEN: "repair-status--pending",
    SUBMITTED: "repair-status--submitted",
    APPROVED: "repair-status--approved",
    REJECTED: "repair-status--rejected",
    CLOSED: "repair-status--cancelled",
};

function StatCard({ title, value, description, icon, loading }) {
    return (
        <Link to="/supplier-claims" className="customer-stat-card role-dashboard-card">
            <div className="customer-stat-heading">
                <div className="role-dashboard-card-icon">
                    <SidebarIcon name={icon} className="role-dashboard-icon" />
                </div>
                <span className="customer-stat-title">{title}</span>
            </div>
            <strong className="customer-stat-value">{loading ? "—" : value}</strong>
            <small className="customer-stat-description">{description}</small>
        </Link>
    );
}

export default function SupplierClaimsPage() {
    const [token] = useState(() => getSession()?.token);
    const api = useMemo(() => createSupplierClaimService(token), [token]);

    const [session, setSession] = useState(null);
    const [claims, setClaims] = useState([]);
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({ total: 0, pages: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [creating, setCreating] = useState(false);
    const [selectedClaimId, setSelectedClaimId] = useState(null);

    useEffect(() => {
        let active = true;
        const params = { page, limit: PAGE_SIZE };
        if (status) params.status = status;

        Promise.all([api.getSession(), api.listClaims(params)])
            .then(([sessionResult, claimsResult]) => {
                if (!active) return;
                setSession(sessionResult);
                setClaims(claimsResult.data);
                setPagination(claimsResult.pagination);
                setError("");
            })
            .catch((requestError) => {
                if (active) setError(claimErrorMessage(requestError));
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, page, status, refresh]);

    const reload = () => {
        setLoading(true);
        setError("");
        setRefresh((value) => value + 1);
    };

    const handleCreated = (result) => {
        setCreating(false);
        setMessage(result.message || "Supplier claim created.");
        setSelectedClaimId(result.data._id);
        setPage(1);
        reload();
    };

    const goToPage = (step) => {
        setPage((value) => value + step);
        setLoading(true);
        setError("");
    };

    const canManage = session?.permissions?.canManageClaims;
    const countBy = (test) => claims.filter(test).length;

    const stats = [
        {
            title: "Total Matching Claims",
            value: pagination.total,
            description: "Claims matching the filter",
            icon: "supplierClaims",
        },
        {
            title: "Active Claims",
            value: countBy((c) => !["CLOSED", "REJECTED"].includes(c.status)),
            description: "Active on this page",
            icon: "dispatchTracking",
        },
        {
            title: "Approved Claims",
            value: countBy((c) => c.status === "APPROVED"),
            description: "Approved on this page",
            icon: "warrantyManagement",
        },
        {
            title: "Closed Claims",
            value: countBy((c) => c.status === "CLOSED"),
            description: "Closed on this page",
            icon: "complaintResolution",
        },
    ];

    return (
        <div className="f11-page">
            <div className="f11-inner">
                <header className="f11-header">
                    <div>
                        <h1>Supplier Claims</h1>
                        <p>
                            Track defective parts, supplier decisions,
                            returns, replacements and credits.
                        </p>
                    </div>

                    <div className="f11-actions">
                        {canManage && (
                            <button
                                type="button"
                                className="repair-primary-btn"
                                disabled={loading || Boolean(error)}
                                onClick={() => setCreating(true)}
                            >
                                + Create Claim
                            </button>
                        )}
                    </div>
                </header>

                <section className="customer-stats-grid">
                    {stats.map((stat) => (
                        <StatCard key={stat.title} {...stat} loading={loading} />
                    ))}
                </section>

                <div className="repair-alert">
                    Supplier submissions and responses are recorded manually
                    for demonstration. This workflow does not contact suppliers
                    or process payments.
                </div>

                {message && (
                    <div className="repair-alert f4-alert-success" role="status">
                        <span>{message}</span>
                        <button
                            type="button"
                            aria-label="Dismiss notification"
                            onClick={() => setMessage("")}
                        >
                            ×
                        </button>
                    </div>
                )}

                {error && (
                    <div className="repair-alert f4-alert-error" role="alert">
                        {error}
                    </div>
                )}

                <section className="f11-panel">
                    <div className="f11-panel-heading">
                        <div>
                            <h2>Supplier Claim Records</h2>
                            <p>Times shown in Bangladesh time.</p>
                        </div>
                        <span className="f11-count">{pagination.total} claim(s)</span>
                    </div>

                    <div className="f11-toolbar">
                        <label className="repair-field">
                            <span>Claim Status</span>
                            <select
                                id="supplier-claim-status"
                                value={status}
                                disabled={loading}
                                onChange={(event) => {
                                    setStatus(event.target.value);
                                    setPage(1);
                                    setLoading(true);
                                    setError("");
                                }}
                            >
                                <option value="">All statuses</option>
                                {["OPEN", "SUBMITTED", "APPROVED", "REJECTED", "CLOSED"].map((value) => (
                                    <option key={value} value={value}>
                                        {claimLabel(value)}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <button
                            type="button"
                            className="manager-refresh-button"
                            onClick={reload}
                            disabled={loading}
                        >
                            {loading ? "Refreshing…" : "Refresh"}
                        </button>
                    </div>

                    {loading ? (
                        <div className="intake-loading">Loading supplier claims...</div>
                    ) : error ? null : (
                        <>
                            {claims.length === 0 ? (
                                <div className="intake-empty">
                                    <h3>No supplier claims found</h3>
                                    <p>No claims match the selected status filter.</p>
                                    {canManage && (
                                        <button
                                            type="button"
                                            className="repair-primary-btn"
                                            onClick={() => setCreating(true)}
                                        >
                                            Create first claim
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div className="f11-table-wrap">
                                    <table className="f11-table">
                                        <thead>
                                            <tr>
                                                <th>Claim / Date</th>
                                                <th>Part / Supplier</th>
                                                <th>Origin</th>
                                                <th>Quantities</th>
                                                <th>Resolution</th>
                                                <th>Status</th>
                                                <th>Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {claims.map((claim) => (
                                                <tr key={claim._id}>
                                                    <td>
                                                        <strong>{claim.claimNumber}</strong>
                                                        <span className="f4-table-secondary">
                                                            {formatClaimDate(claim.createdAt)}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <strong>{claim.part?.name || "Part unavailable"}</strong>
                                                        <span className="f4-table-secondary">{claim.supplierName}</span>
                                                        <span className="f4-table-secondary">
                                                            {claim.purchaseOrder?.orderNumber || "—"}
                                                        </span>
                                                    </td>
                                                    <td>{claimLabel(claim.origin)}</td>
                                                    <td>
                                                        <span>Claimed: {claim.quantity}</span>
                                                        <span>Returned: {claim.returnedQuantity || 0}</span>
                                                        <span>Replaced: {claim.replacementQuantity || 0}</span>
                                                        <span>Credited: {claim.creditedQuantity || 0}</span>
                                                    </td>
                                                    <td>
                                                        <span>Requested: {claimLabel(claim.requestedResolution)}</span>
                                                        <span>Approved: {claimLabel(claim.approvedResolution)}</span>
                                                    </td>
                                                    <td>
                                                        <span
                                                            className={`repair-status ${statusClass[claim.status] || "repair-status--submitted"}`}
                                                        >
                                                            {claimLabel(claim.status)}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <button
                                                            type="button"
                                                            className="repair-view-btn"
                                                            onClick={() => setSelectedClaimId(claim._id)}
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

                            <div className="f4-pagination">
                                <button
                                    type="button"
                                    className="repair-secondary-btn"
                                    disabled={loading || page <= 1}
                                    onClick={() => goToPage(-1)}
                                >
                                    Previous
                                </button>
                                <span>Page {page} of {Math.max(1, pagination.pages)}</span>
                                <button
                                    type="button"
                                    className="repair-secondary-btn"
                                    disabled={loading || page >= pagination.pages}
                                    onClick={() => goToPage(1)}
                                >
                                    Next
                                </button>
                            </div>
                        </>
                    )}
                </section>
            </div>

            {creating && (
                <CreateSupplierClaimDialog
                    api={api}
                    onClose={() => {
                        setCreating(false);
                        reload();
                    }}
                    onCreated={handleCreated}
                />
            )}

            {selectedClaimId && (
                <SupplierClaimDetailsDialog
                    api={api}
                    claimId={selectedClaimId}
                    permissions={session?.permissions}
                    onClose={() => setSelectedClaimId(null)}
                    onChanged={reload}
                />
            )}
        </div>
    );
}