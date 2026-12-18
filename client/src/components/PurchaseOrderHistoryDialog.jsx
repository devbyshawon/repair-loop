import { useEffect, useState } from "react";

import ResolvePurchaseEmailDialog from "./ResolvePurchaseEmailDialog";

import {
    formatPurchaseDate,
    purchaseErrorMessage,
    purchaseStatusLabel,
} from "../utils/purchaseOrderUtils";

function Notice({ type = "info", children, onClose }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            <div>{children}</div>
            {onClose && (
                <button
                    type="button"
                    className="purchase-text-btn"
                    onClick={onClose}
                >
                    Dismiss
                </button>
            )}
        </div>
    );
}

export default function PurchaseOrderHistoryDialog({
    api,
    order,
    onClose,
}) {
    const [type, setType] = useState("receipts");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [records, setRecords] = useState([]);
    const [currentOrder, setCurrentOrder] = useState(order);
    const [resolvableId, setResolvableId] = useState(null);
    const [resolvingAttempt, setResolvingAttempt] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getOrderHistory(order._id, {
                type,
                page,
                limit: 10,
            }),
            api.getOrder(order._id),
            api.getSession(),
        ])
            .then(([historyData, orderData, sessionData]) => {
                if (!active) return;

                const latest = historyData.records[0];
                const freshOrder = orderData.order;

                const unresolved =
                    latest &&
                    !latest.resolvedAs &&
                    ["SENDING", "UNKNOWN"].includes(latest.status) &&
                    freshOrder.emailStatus === latest.status &&
                    freshOrder.approvalStatus === "APPROVED";

                const oldEnough =
                    latest &&
                    (
                        latest.status === "UNKNOWN" ||
                        (
                            latest.status === "SENDING" &&
                            Date.now() -
                                new Date(latest.createdAt).getTime() >=
                                5 * 60 * 1000
                        )
                    );

                const canResolve =
                    sessionData.permissions?.canResolveEmail &&
                    type === "emails" &&
                    page === 1 &&
                    unresolved &&
                    oldEnough;

                setResolvableId(canResolve ? latest._id : null);
                setCurrentOrder(freshOrder);
                setRecords(historyData.records || []);
                setPages(historyData.pagination?.pages || 0);
                setTotal(historyData.pagination?.total || 0);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setResolvableId(null);
                setRecords([]);
                setPages(0);
                setTotal(0);
                setError(purchaseErrorMessage(requestError));
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, order._id, type, page, refresh]);

    const reload = () => {
        setLoading(true);
        setResolvableId(null);
        setRefresh((value) => value + 1);
    };

    const closeResolution = () => {
        setResolvingAttempt(null);
        reload();
    };

    const handleResolved = (result) => {
        setSuccess(result.message);
        closeResolution();
    };

    const changeType = (nextType) => {
        setType(nextType);
        setPage(1);
        setLoading(true);
        setResolvableId(null);
        setSuccess("");
    };

    const changePage = (nextPage) => {
        setPage(nextPage);
        setLoading(true);
        setResolvableId(null);
    };

    return (
        <>
            <div className="purchase-modal-backdrop">
                <section
                    className="purchase-dialog wide"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="purchase-history-title"
                >
                    <header className="purchase-dialog-header">
                        <div>
                            <div className="purchase-eyebrow">Order records</div>
                            <h2 id="purchase-history-title">
                                Purchase Order History
                            </h2>
                            <p>
                                {order.orderNumber}
                                {" · "}
                                {currentOrder.part?.name || "Unavailable part"}
                            </p>
                        </div>

                        <button
                            type="button"
                            className="purchase-dialog-close"
                            disabled={Boolean(resolvingAttempt)}
                            onClick={onClose}
                            aria-label="Close dialog"
                        >
                            ×
                        </button>
                    </header>

                    <div className="purchase-dialog-content">
                        <div className="purchase-toolbar">
                            <div className="purchase-field">
                                <label htmlFor="purchase-history-type">
                                    History type
                                </label>
                                <select
                                    id="purchase-history-type"
                                    value={type}
                                    disabled={loading}
                                    onChange={(event) =>
                                        changeType(event.target.value)
                                    }
                                >
                                    <option value="receipts">Deliveries</option>
                                    <option value="cancellations">Cancellations</option>
                                    <option value="emails">Email attempts</option>
                                </select>
                            </div>

                            <button
                                type="button"
                                className="purchase-secondary-btn"
                                disabled={loading}
                                onClick={reload}
                            >
                                {loading ? "Refreshing..." : "Refresh"}
                            </button>
                        </div>

                        {error && <Notice type="error">{error}</Notice>}

                        {success && (
                            <Notice
                                type="success"
                                onClose={() => setSuccess("")}
                            >
                                {success}
                            </Notice>
                        )}

                        {loading ? (
                            <div className="purchase-loading">
                                Loading purchase order history...
                            </div>
                        ) : (
                            <>
                                <p className="purchase-muted">
                                    {total} matching records. Times shown in Bangladesh time.
                                </p>

                                {records.length === 0 && (
                                    <div className="purchase-empty">
                                        No records found for this history type.
                                    </div>
                                )}

                                {records.map((record) => (
                                    <article
                                        className="purchase-record-card"
                                        key={record._id}
                                    >
                                        <div className="purchase-inline-actions">
                                            <h3>
                                                {type === "receipts"
                                                    ? "Delivery record"
                                                    : type === "cancellations"
                                                      ? "Cancellation record"
                                                      : "Email attempt"}
                                            </h3>

                                            {type === "emails" && (
                                                <span
                                                    className={`purchase-badge ${
                                                        String(record.status).toLowerCase()
                                                    }`}
                                                >
                                                    {purchaseStatusLabel(record.status)}
                                                </span>
                                            )}
                                        </div>

                                        <p>
                                            <strong>Recorded:</strong>{" "}
                                            {formatPurchaseDate(record.createdAt)}
                                        </p>

                                        {type === "receipts" && (
                                            <>
                                                <p>
                                                    <strong>Delivery time:</strong>{" "}
                                                    {formatPurchaseDate(record.receivedAt)}
                                                </p>
                                                <p>
                                                    <strong>Accepted:</strong>{" "}
                                                    {record.acceptedQuantity}
                                                    {" · "}
                                                    <strong>Damaged:</strong>{" "}
                                                    {record.damagedQuantity}
                                                    {" · "}
                                                    <strong>Incorrect:</strong>{" "}
                                                    {record.incorrectQuantity}
                                                    {" · "}
                                                    <strong>Missing:</strong>{" "}
                                                    {record.shortageQuantity}
                                                </p>
                                                <p>
                                                    <strong>Recorded by:</strong>{" "}
                                                    {record.recordedBy?.fullName ||
                                                        "Unavailable user"}
                                                </p>
                                                <p style={{ whiteSpace: "pre-wrap" }}>
                                                    <strong>Notes:</strong>{" "}
                                                    {record.reason}
                                                </p>
                                            </>
                                        )}

                                        {type === "cancellations" && (
                                            <>
                                                <p>
                                                    <strong>Cancelled quantity:</strong>{" "}
                                                    {record.quantity}
                                                </p>
                                                <p>
                                                    <strong>Cancelled by:</strong>{" "}
                                                    {record.cancelledBy?.fullName ||
                                                        "Unavailable user"}
                                                </p>
                                                <p style={{ whiteSpace: "pre-wrap" }}>
                                                    <strong>Reason:</strong>{" "}
                                                    {record.reason}
                                                </p>
                                            </>
                                        )}

                                        {type === "emails" && (
                                            <>
                                                <p>
                                                    <strong>Recipient:</strong>{" "}
                                                    {record.recipient}
                                                </p>
                                                <p>
                                                    <strong>Requested by:</strong>{" "}
                                                    {record.requestedBy?.fullName ||
                                                        "Unavailable user"}
                                                </p>
                                                <p>
                                                    <strong>Completed:</strong>{" "}
                                                    {formatPurchaseDate(record.completedAt)}
                                                </p>
                                                <p>
                                                    <strong>Provider HTTP status:</strong>{" "}
                                                    {record.httpStatus ?? "—"}
                                                </p>
                                                <p>
                                                    <strong>Provider message ID:</strong>{" "}
                                                    {record.providerMessageId || "—"}
                                                </p>
                                                <p>
                                                    <strong>Result:</strong>{" "}
                                                    {record.message || "No result recorded yet."}
                                                </p>

                                                {record.resolvedAs && (
                                                    <div className="purchase-detail-card">
                                                        <h3>Resolution</h3>
                                                        <p>
                                                            <strong>Outcome:</strong>{" "}
                                                            {purchaseStatusLabel(record.resolvedAs)}
                                                        </p>
                                                        <p>
                                                            <strong>Resolved by:</strong>{" "}
                                                            {record.resolvedBy?.fullName ||
                                                                "Unavailable user"}
                                                        </p>
                                                        <p>
                                                            <strong>Resolved at:</strong>{" "}
                                                            {formatPurchaseDate(record.resolvedAt)}
                                                        </p>
                                                        <p>
                                                            <strong>Note:</strong>{" "}
                                                            {record.resolutionNote}
                                                        </p>
                                                    </div>
                                                )}

                                                {record.status === "SENDING" &&
                                                    !record.resolvedAs && (
                                                        <Notice type="info">
                                                            Allow at least five minutes before
                                                            manual resolution. Refresh to check
                                                            eligibility.
                                                        </Notice>
                                                    )}

                                                {resolvableId === record._id && (
                                                    <button
                                                        type="button"
                                                        className="purchase-primary-btn"
                                                        onClick={() => {
                                                            setSuccess("");
                                                            setResolvingAttempt(record);
                                                        }}
                                                    >
                                                        Resolve Email
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    </article>
                                ))}

                                {pages > 1 && (
                                    <div className="purchase-pagination">
                                        <button
                                            type="button"
                                            disabled={page <= 1}
                                            onClick={() => changePage(page - 1)}
                                        >
                                            Previous
                                        </button>
                                        <span>Page {page} of {pages}</span>
                                        <button
                                            type="button"
                                            disabled={page >= pages}
                                            onClick={() => changePage(page + 1)}
                                        >
                                            Next
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    <footer className="purchase-dialog-footer">
                        <button
                            type="button"
                            className="purchase-secondary-btn"
                            disabled={Boolean(resolvingAttempt)}
                            onClick={onClose}
                        >
                            Close
                        </button>
                    </footer>
                </section>
            </div>

            {resolvingAttempt && (
                <ResolvePurchaseEmailDialog
                    key={resolvingAttempt._id}
                    api={api}
                    order={currentOrder}
                    attempt={resolvingAttempt}
                    onClose={closeResolution}
                    onResolved={handleResolved}
                />
            )}
        </>
    );
}