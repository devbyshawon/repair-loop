import { useEffect, useMemo, useState } from "react";

import CreateReplenishmentPlanDialog from "../components/CreateReplenishmentPlanDialog";
import ReplenishmentPlanDetailsDialog from "../components/ReplenishmentPlanDetailsDialog";

import { createReplenishmentService } from "../services/replenishmentService";
import { getSession } from "../utils/authSession";

import { formatReplenishmentDate, replenishmentError } from "../utils/replenishmentUtils";

import "../styles/replenishment.css";

const STATUS_OPTIONS = [
    { value: "", label: "All statuses" },
    { value: "PENDING", label: "Pending" },
    { value: "APPROVED", label: "Approved" },
    { value: "REJECTED", label: "Rejected" },
];

function StatusBadge({ status }) {
    const normalized = String(status || "").toUpperCase();

    return (
        <span className={`replenishment-status replenishment-status-${normalized.toLowerCase()}`}>
            {normalized || "UNKNOWN"}
        </span>
    );
}

function AlertMessage({ type = "info", children, onClose }) {
    return (
        <div className={`replenishment-alert replenishment-alert-${type}`} role="status">
            <span>{children}</span>
            {onClose && (
                <button
                    type="button"
                    className="replenishment-alert-dismiss"
                    aria-label="Dismiss message"
                    onClick={onClose}
                >
                    ×
                </button>
            )}
        </div>
    );
}

function LoadingIndicator() {
    return (
        <div className="replenishment-loading" aria-label="Loading">
            <span className="replenishment-spinner" />
            <span>Loading replenishment records…</span>
        </div>
    );
}

export default function ReplenishmentPlansPage() {
    const [session] = useState(() => getSession());

    const api = useMemo(
        () => createReplenishmentService(session?.token),
        [session?.token]
    );

    const [context, setContext] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);
    const [creating, setCreating] = useState(false);
    const [selectedPlanId, setSelectedPlanId] = useState(null);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getSession(),
            api.listPlans({
                page,
                limit: 10,
                ...(status ? { status } : {}),
            }),
        ])
            .then(([staffSession, plans]) => {
                if (!active) return;

                setContext({ session: staffSession, plans });
                setError("");
            })
            .catch((requestError) => {
                if (active) {
                    setContext(null);
                    setError(replenishmentError(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, status, page, revision]);

    const refresh = () => {
        setLoading(true);
        setError("");
        setRevision((current) => current + 1);
    };

    const created = (plan) => {
        setCreating(false);
        setSelectedPlanId(plan._id);
        setMessage("Restocking plan created. Manager review is required.");
        refresh();
    };

    const plans = context?.plans?.data || [];
    const pagination = context?.plans?.pagination;

    const canPrepare =
        context?.session?.permissions?.canCreatePlans === true;

    return (
        <main className="replenishment-page">
            <div className="replenishment-page-inner">
                <header className="replenishment-page-header">
                    <div className="replenishment-page-heading">
                        <h1>Stock Replenishment Planning</h1>
                        <p>
                            Review stock and repair usage, prepare restocking
                            plans, and track their approval and purchase orders.
                        </p>
                    </div>

                    {canPrepare && (
                        <button
                            type="button"
                            className="replenishment-primary-btn"
                            disabled={loading}
                            onClick={() => setCreating(true)}
                        >
                            Create Restocking Plan
                        </button>
                    )}
                </header>

                <AlertMessage type="info">
                    Plans do not change stock or place orders. Approved plans
                    can be used to prepare purchase orders, which follow the
                    existing F6 approval and delivery process.
                </AlertMessage>

                {message && (
                    <AlertMessage type="success" onClose={() => setMessage("")}>
                        {message}
                    </AlertMessage>
                )}

                {error && <AlertMessage type="error">{error}</AlertMessage>}

                <section className="replenishment-panel">
                    <div className="replenishment-panel-heading">
                        <div>
                            <h2>Replenishment Plans</h2>
                            <p>Review and track prepared restocking plans.</p>
                        </div>

                        {pagination && !loading && (
                            <span className="replenishment-total-count">
                                {pagination.total} Total Plans
                            </span>
                        )}
                    </div>

                    <div className="replenishment-toolbar">
                        <div className="replenishment-field replenishment-filter-field">
                            <label htmlFor="replenishment-status-filter">
                                Plan Status
                            </label>
                            <select
                                id="replenishment-status-filter"
                                value={status}
                                disabled={loading}
                                onChange={(event) => {
                                    setStatus(event.target.value);
                                    setPage(1);
                                    setLoading(true);
                                }}
                            >
                                {STATUS_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <button
                            type="button"
                            className="manager-refresh-button"
                            disabled={loading}
                            onClick={refresh}
                        >
                            Refresh
                        </button>
                    </div>

                    {loading ? (
                        <LoadingIndicator />
                    ) : context ? (
                        <>
                            <p className="replenishment-table-meta">
                                {pagination.total} matching plans. Times shown
                                in Bangladesh time.
                            </p>

                            <div className="replenishment-table-wrap">
                                <table className="replenishment-table">
                                    <thead>
                                        <tr>
                                            <th>Plan / Date</th>
                                            <th>Title / Parts</th>
                                            <th>Created By</th>
                                            <th>Status</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {plans.length === 0 && (
                                            <tr>
                                                <td
                                                    className="replenishment-empty-state"
                                                    colSpan={5}
                                                >
                                                    No plans match this filter.
                                                </td>
                                            </tr>
                                        )}

                                        {plans.map((plan) => (
                                            <tr key={plan._id}>
                                                <td>
                                                    <span className="replenishment-table-primary">
                                                        {plan.planNumber}
                                                    </span>
                                                    <span className="replenishment-table-secondary">
                                                        {formatReplenishmentDate(plan.createdAt)}
                                                    </span>
                                                </td>

                                                <td>
                                                    <span className="replenishment-table-title">
                                                        {plan.title}
                                                    </span>
                                                    <span className="replenishment-table-secondary">
                                                        {plan.items
                                                            .map(
                                                                (item) =>
                                                                    `${item.partName}: ${item.plannedQuantity}`
                                                            )
                                                            .join(", ")}
                                                    </span>
                                                </td>

                                                <td>{plan.createdBy?.fullName || "-"}</td>

                                                <td>
                                                    <StatusBadge status={plan.status} />
                                                </td>

                                                <td>
                                                    <button
                                                        type="button"
                                                        className="replenishment-details-btn"
                                                        onClick={() =>
                                                            setSelectedPlanId(plan._id)
                                                        }
                                                    >
                                                        Details
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="replenishment-pagination">
                                <button
                                    type="button"
                                    disabled={page <= 1}
                                    onClick={() => {
                                        setPage((current) => current - 1);
                                        setLoading(true);
                                    }}
                                >
                                    Previous
                                </button>

                                <span>
                                    Page {page} of {Math.max(1, pagination.pages)}
                                </span>

                                <button
                                    type="button"
                                    disabled={page >= pagination.pages}
                                    onClick={() => {
                                        setPage((current) => current + 1);
                                        setLoading(true);
                                    }}
                                >
                                    Next
                                </button>
                            </div>
                        </>
                    ) : null}
                </section>
            </div>

            {creating && (
                <CreateReplenishmentPlanDialog
                    api={api}
                    onClose={() => setCreating(false)}
                    onCreated={created}
                />
            )}

            {selectedPlanId && (
                <ReplenishmentPlanDetailsDialog
                    key={selectedPlanId}
                    api={api}
                    planId={selectedPlanId}
                    onClose={() => setSelectedPlanId(null)}
                    onChanged={refresh}
                />
            )}
        </main>
    );
}