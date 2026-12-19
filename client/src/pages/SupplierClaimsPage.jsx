import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import CreateSupplierClaimDialog from "../components/CreateSupplierClaimDialog";
import SupplierClaimDetailsDialog from "../components/SupplierClaimDetailsDialog";

import { getSession } from "../utils/authSession";
import { createSupplierClaimService } from "../services/supplierClaimService";

import {
    claimErrorMessage,
    claimLabel,
    formatClaimDate,
} from "../utils/supplierClaimUtils";

const PAGE_SIZE = 10;

const statusClass = {
    OPEN: "repair-status--pending",
    SUBMITTED: "repair-status--submitted",
    APPROVED: "repair-status--approved",
    REJECTED: "repair-status--rejected",
    CLOSED: "repair-status--cancelled",
};

export default function SupplierClaimsPage() {
    const [token] = useState(() => getSession()?.token);

    const api = useMemo(
        () => createSupplierClaimService(token),
        [token]
    );

    const [session, setSession] = useState(null);
    const [claims, setClaims] = useState([]);
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(1);

    const [pagination, setPagination] = useState({
        total: 0,
        pages: 0,
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);

    const [creating, setCreating] = useState(false);
    const [selectedClaimId, setSelectedClaimId] = useState(null);

    useEffect(() => {
        let active = true;

        const params = {
            page,
            limit: PAGE_SIZE,
        };

        if (status) {
            params.status = status;
        }

        Promise.all([
            api.getSession(),
            api.listClaims(params),
        ])
            .then(([sessionResult, claimsResult]) => {
                if (!active) return;

                setSession(sessionResult);
                setClaims(claimsResult.data);
                setPagination(claimsResult.pagination);
                setError("");
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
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

    const openClaims = claims.filter(
        (claim) => !["CLOSED", "REJECTED"].includes(claim.status)
    ).length;

    const approvedClaims = claims.filter(
        (claim) => claim.status === "APPROVED"
    ).length;

    const closedClaims = claims.filter(
        (claim) => claim.status === "CLOSED"
    ).length;

    return (
        <section className="farah-intake admin-intake repair-page f4-workspace">
            <header className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">
                        INVENTORY MANAGEMENT
                    </span>

                    <h1>Supplier Claims</h1>

                    <p>
                        Track defective parts, supplier decisions,
                        returns, replacements and credits.
                    </p>

                    {session?.user && (
                        <p className="intake-page-subtitle">
                            Signed in as {session.user.fullName}
                            {" · "}
                            {session.user.role}
                        </p>
                    )}
                </div>

                {session?.permissions?.canManageClaims && (
                    <button
                        type="button"
                        className="repair-primary-btn"
                        disabled={loading || Boolean(error)}
                        onClick={() => setCreating(true)}
                    >
                        + Create Claim
                    </button>
                )}
            </header>

            <div className="intake-stats">
                <div className="intake-stat-card">
                    <span>Total Matching Claims</span>
                    <strong>{pagination.total}</strong>
                </div>

                <div className="intake-stat-card">
                    <span>Active Claims on This Page</span>
                    <strong>{openClaims}</strong>
                </div>

                <div className="intake-stat-card">
                    <span>Approved on This Page</span>
                    <strong>{approvedClaims}</strong>
                </div>

                <div className="intake-stat-card">
                    <span>Closed on This Page</span>
                    <strong>{closedClaims}</strong>
                </div>
            </div>

            <section className="intake-assessment-card repair-list-card">
                <div className="intake-section-heading repair-list-heading">
                    <div>
                        <h2>Claim Management</h2>
                        <p>
                            Filter claims by their current workflow status
                            and review individual claim records.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-secondary-btn"
                        onClick={reload}
                        disabled={loading}
                    >
                        Refresh
                    </button>
                </div>

                <div className="repair-form-grid">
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

                            {[
                                "OPEN",
                                "SUBMITTED",
                                "APPROVED",
                                "REJECTED",
                                "CLOSED",
                            ].map((value) => (
                                <option key={value} value={value}>
                                    {claimLabel(value)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div className="repair-field">
                        <span>Navigation</span>

                        <div className="f4-heading-actions">
                            <Link
                                to="/dashboard"
                                className="repair-secondary-btn"
                            >
                                Dashboard
                            </Link>

                            <Link
                                to="/inventory"
                                className="repair-secondary-btn"
                            >
                                Inventory
                            </Link>

                            <Link
                                to="/purchase-orders"
                                className="repair-secondary-btn"
                            >
                                Purchase Orders
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            <div className="repair-alert f4-alert-info">
                Supplier submissions and responses are recorded manually
                for demonstration. This workflow does not contact suppliers
                or process payments.
            </div>

            {message && (
                <div
                    className="repair-alert f4-alert-success"
                    role="status"
                >
                    <span>{message}</span>

                    <button
                        type="button"
                        className="f4-alert-close"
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

            <section className="intake-assessment-card repair-list-card">
                <div className="intake-section-heading repair-list-heading">
                    <div>
                        <h2>Supplier Claim Records</h2>
                        <p>
                            {pagination.total} matching claims.
                            {" "}Times shown in Bangladesh time.
                        </p>
                    </div>
                </div>

                {loading ? (
                    <div className="intake-loading">
                        <p>Loading supplier claims...</p>
                    </div>
                ) : error ? null : claims.length === 0 ? (
                    <div className="repair-empty intake-empty">
                        <h3>No supplier claims found</h3>
                        <p>
                            No claims match the selected status filter.
                        </p>

                        {session?.permissions?.canManageClaims && (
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
                    <>
                        <div className="repair-table-wrapper intake-table-wrapper">
                            <table className="repair-table intake-case-table f4-request-table">
                                <thead>
                                    <tr>
                                        <th>Claim / Date</th>
                                        <th>Part / Supplier</th>
                                        <th>Origin</th>
                                        <th>Quantities</th>
                                        <th>Resolution</th>
                                        <th>Status</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {claims.map((claim) => (
                                        <tr key={claim._id}>
                                            <td>
                                                <strong>
                                                    {claim.claimNumber}
                                                </strong>

                                                <span className="f4-table-secondary">
                                                    {formatClaimDate(
                                                        claim.createdAt
                                                    )}
                                                </span>
                                            </td>

                                            <td>
                                                <strong>
                                                    {claim.part?.name ||
                                                        "Part unavailable"}
                                                </strong>

                                                <span className="f4-table-secondary">
                                                    {claim.supplierName}
                                                </span>

                                                <span className="f4-table-secondary">
                                                    {claim.purchaseOrder
                                                        ?.orderNumber || "—"}
                                                </span>
                                            </td>

                                            <td>
                                                {claimLabel(claim.origin)}
                                            </td>

                                            <td>
                                                <div className="f11-quantity-list">
                                                    <span>
                                                        Claimed:{" "}
                                                        {claim.quantity}
                                                    </span>

                                                    <span>
                                                        Returned:{" "}
                                                        {claim.returnedQuantity || 0}
                                                    </span>

                                                    <span>
                                                        Replaced:{" "}
                                                        {claim.replacementQuantity || 0}
                                                    </span>

                                                    <span>
                                                        Credited:{" "}
                                                        {claim.creditedQuantity || 0}
                                                    </span>
                                                </div>
                                            </td>

                                            <td>
                                                <div className="f11-resolution-list">
                                                    <span>
                                                        Requested:{" "}
                                                        {claimLabel(
                                                            claim.requestedResolution
                                                        )}
                                                    </span>

                                                    <span>
                                                        Approved:{" "}
                                                        {claimLabel(
                                                            claim.approvedResolution
                                                        )}
                                                    </span>
                                                </div>
                                            </td>

                                            <td>
                                                <span
                                                    className={`repair-status ${
                                                        statusClass[claim.status] ||
                                                        "repair-status--submitted"
                                                    }`}
                                                >
                                                    {claimLabel(claim.status)}
                                                </span>
                                            </td>

                                            <td>
                                                <button
                                                    type="button"
                                                    className="repair-view-btn"
                                                    onClick={() =>
                                                        setSelectedClaimId(
                                                            claim._id
                                                        )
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

                        {pagination.pages > 1 && (
                            <div className="f4-pagination">
                                <span>
                                    {pagination.total} claim(s)
                                    {" · "}
                                    Page {page} of {pagination.pages}
                                </span>

                                <div>
                                    <button
                                        type="button"
                                        className="repair-secondary-btn"
                                        disabled={loading || page <= 1}
                                        onClick={() => {
                                            setPage((value) => value - 1);
                                            setLoading(true);
                                            setError("");
                                        }}
                                    >
                                        Previous
                                    </button>

                                    <button
                                        type="button"
                                        className="repair-secondary-btn"
                                        disabled={
                                            loading ||
                                            page >= pagination.pages
                                        }
                                        onClick={() => {
                                            setPage((value) => value + 1);
                                            setLoading(true);
                                            setError("");
                                        }}
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </section>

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
        </section>
    );
}