import { useEffect, useState } from "react";
import API from "../../services/authService";

const PAGE_SIZE = 10;

const statusClass = {
    Pending: "repair-status--pending",
    Approved: "repair-status--approved",
    Rejected: "repair-status--rejected",
    Cancelled: "repair-status--cancelled",
};

function errorMessage(error) {
    return (
        error.response?.data?.message ||
        error.message ||
        "Unable to complete the request."
    );
}

function LoanDecisionDialog({ request, mode, onConfirm, onClose }) {
    const [text, setText] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const approving = mode === "approve";
    const maximum = approving ? 4000 : 1000;

    async function handleSubmit(event) {
        event.preventDefault();

        if (saving) return;

        const value = text.trim();

        if (!value || value.length > maximum) {
            setError(`Enter 1 to ${maximum} characters.`);
            return;
        }

        setError("");
        setSaving(true);

        try {
            await onConfirm(value);
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setSaving(false);
        }
    }

    return (
        <div
            className="repair-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) {
                    onClose();
                }
            }}
        >
            <section
                className="repair-modal f4-decision-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f4-decision-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">REQUEST REVIEW</p>
                        <h2 id="f4-decision-title">
                            {approving
                                ? "Approve loan request"
                                : "Reject loan request"}
                        </h2>
                        <p>
                            {request.device?.name || "Device unavailable"}
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-modal-close"
                        aria-label="Close dialog"
                        disabled={saving}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </header>

                <form onSubmit={handleSubmit}>
                    <div className="repair-modal-content">
                        <div className="f4-record-details">
                            <div>
                                <span>Customer contact</span>
                                <strong>{request.contactName}</strong>
                            </div>
                            <div>
                                <span>Phone</span>
                                <strong>{request.contactPhone}</strong>
                            </div>
                        </div>

                        {approving && (
                            <div className="repair-alert f4-alert-info">
                                Approval reserves this device. The issue date,
                                due date and handover condition will be
                                recorded when the device is issued.
                            </div>
                        )}

                        {error && (
                            <div
                                className="repair-alert f4-alert-error"
                                role="alert"
                            >
                                {error}
                            </div>
                        )}

                        <label className="repair-field">
                            <span>
                                {approving
                                    ? "Lending terms *"
                                    : "Rejection reason *"}
                            </span>
                            <textarea
                                rows={5}
                                value={text}
                                maxLength={maximum}
                                onChange={(event) =>
                                    setText(event.target.value)
                                }
                                required
                                disabled={saving}
                            />
                            <small>
                                Required. Maximum {maximum} characters.
                            </small>
                        </label>
                    </div>

                    <footer className="repair-modal-footer">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            onClick={onClose}
                            disabled={saving}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            className="repair-primary-btn"
                            disabled={saving || !text.trim()}
                        >
                            {saving
                                ? "Saving..."
                                : approving
                                  ? "Approve and reserve"
                                  : "Reject request"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}

function LoanRequestManagement({
    refreshKey = 0,
    onDecision,
    onAccessDenied,
}) {
    const [result, setResult] = useState({
        key: "",
        requests: [],
        total: 0,
        error: "",
    });

    const [status, setStatus] = useState("Pending");
    const [page, setPage] = useState(1);
    const [reloadVersion, setReloadVersion] = useState(0);
    const [notice, setNotice] = useState("");
    const [decision, setDecision] = useState(null);

    const requestKey =
        `${status}:${page}:${reloadVersion}:${refreshKey}`;

    const requests = result.requests;
    const total = result.total;
    const loading = result.key !== requestKey;
    const error = loading ? "" : result.error;

    useEffect(() => {
        const controller = new AbortController();

        async function loadRequests() {
            try {
                const { data } = await API.get("/loan-requests/manage", {
                    params: {
                        status,
                        page,
                        limit: PAGE_SIZE,
                    },
                    signal: controller.signal,
                });

                if (controller.signal.aborted) return;

                if (!data.success || !Array.isArray(data.requests)) {
                    throw new Error(
                        "The server returned an invalid request list."
                    );
                }

                const lastPage = Math.max(
                    1,
                    Math.ceil(data.total / PAGE_SIZE)
                );

                if (page > lastPage) {
                    setPage(lastPage);
                    return;
                }

                setResult({
                    key: requestKey,
                    requests: data.requests,
                    total: data.total,
                    error: "",
                });
            } catch (requestError) {
                if (!controller.signal.aborted) {
                    setResult({
                        key: requestKey,
                        requests: [],
                        total: 0,
                        error: errorMessage(requestError),
                    });

                    onAccessDenied?.(requestError);
                }
            }
        }

        loadRequests();
        return () => controller.abort();
    }, [status, page, requestKey, onAccessDenied]);

    function openDecision(request, mode) {
        setNotice("");
        setDecision({ request, mode });
    }

    async function submitDecision(text) {
        const { request, mode } = decision;
        let responseMessage;

        try {
            const { data } = await API.post(
                `/loan-requests/${encodeURIComponent(request._id)}/${mode}`,
                mode === "approve"
                    ? { lendingTerms: text }
                    : { reason: text }
            );

            if (!data.success) {
                throw new Error(
                    data.message || "The decision was not confirmed."
                );
            }

            responseMessage = data.message;
        } catch (requestError) {
            onAccessDenied?.(requestError);
            throw new Error(errorMessage(requestError), {
                cause: requestError,
            });
        }

        setDecision(null);
        setNotice(responseMessage || "Loan request updated.");
        setReloadVersion((value) => value + 1);
        onDecision?.();
    }

    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <section className="repair-list-card f4-request-management">
            <div className="repair-list-heading">
                <div>
                    <p className="repair-eyebrow">CUSTOMER REQUESTS</p>
                    <h2>Loan Request Review</h2>
                    <p>
                        Review pending requests and view previous decisions.
                    </p>
                </div>

                <div className="f4-heading-actions">
                    <label className="repair-field f4-inline-filter">
                        <span>Request status</span>
                        <select
                            value={status}
                            disabled={loading}
                            onChange={(event) => {
                                setStatus(event.target.value);
                                setPage(1);
                            }}
                        >
                            {[
                                "Pending",
                                "Approved",
                                "Rejected",
                                "Cancelled",
                                "All",
                            ].map((value) => (
                                <option key={value} value={value}>
                                    {value}
                                </option>
                            ))}
                        </select>
                    </label>

                    <button
                        type="button"
                        className="repair-refresh-btn"
                        disabled={loading}
                        onClick={() =>
                            setReloadVersion((value) => value + 1)
                        }
                    >
                        Refresh
                    </button>
                </div>
            </div>

            {notice && (
                <div className="repair-alert f4-alert-success" role="status">
                    <span>{notice}</span>
                    <button
                        type="button"
                        className="f4-alert-close"
                        aria-label="Dismiss notification"
                        onClick={() => setNotice("")}
                    >
                        ×
                    </button>
                </div>
            )}

            {loading ? (
                <div className="repair-empty">
                    <p>Loading loan requests...</p>
                </div>
            ) : error ? (
                <div className="repair-alert f4-alert-error" role="alert">
                    {error}
                </div>
            ) : requests.length === 0 ? (
                <div className="repair-empty">
                    <h3>No matching loan requests</h3>
                    <p>
                        There are no requests under the selected status.
                    </p>
                </div>
            ) : (
                <div className="repair-table-wrapper">
                    <table className="repair-table f4-request-table">
                        <thead>
                            <tr>
                                <th>Device</th>
                                <th>Customer</th>
                                <th>Requested</th>
                                <th>Status / decision</th>
                                <th>Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {requests.map((request) => {
                                const pending =
                                    request.status === "Pending";

                                const canReserve =
                                    request.device?.status === "Available" &&
                                    !request.device.activeLoan;

                                return (
                                    <tr key={request._id}>
                                        <td>
                                            <div className="f4-table-primary">
                                                {request.device?.name ||
                                                    "Device unavailable"}
                                            </div>
                                            <span className="f4-table-secondary">
                                                {request.device?.deviceCode}
                                            </span>

                                            {request.device && (
                                                <div className="f4-table-status">
                                                    <span
                                                        className={`repair-status ${statusClass[request.device.status] || "repair-status--submitted"}`}
                                                    >
                                                        {request.device.status}
                                                    </span>
                                                </div>
                                            )}
                                        </td>

                                        <td className="f4-table-wrap">
                                            <div className="f4-table-primary">
                                                {request.contactName}
                                            </div>
                                            <div>{request.contactPhone}</div>
                                            {request.customer?.email && (
                                                <span className="f4-table-secondary">
                                                    {request.customer.email}
                                                </span>
                                            )}
                                            {request.notes && (
                                                <p className="f4-table-note">
                                                    {request.notes}
                                                </p>
                                            )}
                                        </td>

                                        <td>
                                            {new Date(
                                                request.createdAt
                                            ).toLocaleString()}
                                        </td>

                                        <td className="f4-table-wrap">
                                            <span
                                                className={`repair-status ${statusClass[request.status] || "repair-status--submitted"}`}
                                            >
                                                {request.status}
                                            </span>

                                            {request.decisionReason && (
                                                <p className="f4-table-note">
                                                    {request.decisionReason}
                                                </p>
                                            )}

                                            {request.reviewedAt && (
                                                <span className="f4-table-secondary">
                                                    Reviewed:{" "}
                                                    {new Date(
                                                        request.reviewedAt
                                                    ).toLocaleString()}
                                                </span>
                                            )}
                                        </td>

                                        <td>
                                            {pending ? (
                                                <div className="f4-table-actions">
                                                    <button
                                                        type="button"
                                                        className="repair-primary-btn"
                                                        disabled={!canReserve}
                                                        onClick={() =>
                                                            openDecision(
                                                                request,
                                                                "approve"
                                                            )
                                                        }
                                                    >
                                                        Approve
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="repair-secondary-btn f4-danger-action"
                                                        onClick={() =>
                                                            openDecision(
                                                                request,
                                                                "reject"
                                                            )
                                                        }
                                                    >
                                                        Reject
                                                    </button>

                                                    {!canReserve && (
                                                        <span className="f4-table-secondary">
                                                            Device unavailable
                                                            for reservation.
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="f4-table-secondary">
                                                    Decision recorded
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {!error && (
                <div className="f4-pagination">
                    <span>
                        {total} request(s) · Page {page} of {pageCount}
                    </span>

                    <div>
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={loading || page <= 1}
                            onClick={() =>
                                setPage((value) => value - 1)
                            }
                        >
                            Previous
                        </button>

                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={loading || page >= pageCount}
                            onClick={() =>
                                setPage((value) => value + 1)
                            }
                        >
                            Next
                        </button>
                    </div>
                </div>
            )}

            {decision && (
                <LoanDecisionDialog
                    key={`${decision.request._id}-${decision.mode}`}
                    request={decision.request}
                    mode={decision.mode}
                    onConfirm={submitDecision}
                    onClose={() => setDecision(null)}
                />
            )}
        </section>
    );
}

export default LoanRequestManagement;