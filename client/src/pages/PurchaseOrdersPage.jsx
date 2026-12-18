import { useEffect, useMemo, useState } from "react";

import { getSession } from "../utils/authSession";
import { createPurchaseOrderService } from "../services/purchaseOrderService";

import CreatePurchaseOrderDialog from "../components/CreatePurchaseOrderDialog";
import ReviewPurchaseOrderDialog from "../components/ReviewPurchaseOrderDialog";
import SendPurchaseOrderDialog from "../components/SendPurchaseOrderDialog";
import RecordPurchaseDeliveryDialog from "../components/RecordPurchaseDeliveryDialog";
import CancelPurchaseQuantityDialog from "../components/CancelPurchaseQuantityDialog";
import PurchaseOrderHistoryDialog from "../components/PurchaseOrderHistoryDialog";

import {
    formatPurchaseDate,
    formatPurchaseMoney,
    purchaseErrorMessage,
    purchaseStatusLabel,
} from "../utils/purchaseOrderUtils";

import "../styles/repairs.css";
import "../styles/purchaseOrders.css";

function statusClass(value) {
    const status = String(value || "").toLowerCase();

    if (status === "pending") return "pending";
    if (status === "approved" || status === "sent" || status === "completed") {
        return status;
    }
    if (status === "rejected" || status === "failed") return status;
    if (status === "unknown" || status === "sending") return status;
    if (status === "not_sent") return "not-sent";

    return "neutral";
}

function StatusBadge({ value }) {
    return (
        <span className={`purchase-badge ${statusClass(value)}`}>
            {purchaseStatusLabel(value)}
        </span>
    );
}

function Notice({ type = "info", children, onClose }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            <div>{children}</div>
            {onClose && (
                <button
                    type="button"
                    className="purchase-text-btn"
                    onClick={onClose}
                    aria-label="Dismiss message"
                >
                    Dismiss
                </button>
            )}
        </div>
    );
}

export default function PurchaseOrdersPage() {
    const [token] = useState(() => getSession()?.token || null);

    const api = useMemo(
        () => createPurchaseOrderService(token),
        [token]
    );

    const [session, setSession] = useState(null);
    const [orders, setOrders] = useState([]);
    const [approvalStatus, setApprovalStatus] = useState("");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(Boolean(token));
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [dialog, setDialog] = useState(null);

    useEffect(() => {
        if (!token) {
            setLoading(false);
            return undefined;
        }

        let active = true;

        Promise.all([
            api.getSession(),
            api.listOrders({
                page,
                limit: 10,
                ...(approvalStatus ? { approvalStatus } : {}),
            }),
        ])
            .then(([sessionData, orderData]) => {
                if (!active) return;

                setSession(sessionData);
                setOrders(orderData.orders || []);
                setPages(orderData.pagination?.pages || 0);
                setTotal(orderData.pagination?.total || 0);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setSession(null);
                setOrders([]);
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
    }, [api, token, page, approvalStatus, refresh]);

    const refreshOrders = () => {
        setLoading(true);
        setError("");
        setRefresh((value) => value + 1);
    };

    const openDialog = (type, order = null) => {
        setSuccess("");
        setDialog({ type, order });
    };

    const closeDialog = () => {
        setDialog(null);
        refreshOrders();
    };

    const handleCompleted = (result) => {
        setSuccess(result?.message || "The purchase order was updated.");
        closeDialog();
    };

    const permissions = session?.permissions || {};

    if (!token) {
        return (
            <div className="repair-page purchase-page">
                <div className="purchase-page-header">
                    <div>
                        <div className="purchase-eyebrow">Inventory management</div>
                        <h1>Purchase Orders</h1>
                        <p className="purchase-subtitle">
                            Please log in to view purchase orders.
                        </p>
                    </div>
                </div>
                <Notice type="warning">
                    Your session is not available. Please log in again.
                </Notice>
            </div>
        );
    }

    return (
        <div className="repair-page purchase-page">
            <div className="purchase-page-header">
                <div>
                    <div className="purchase-eyebrow">Inventory management</div>
                    <h1>Purchase Orders</h1>
                    <p className="purchase-subtitle">
                        Create and review orders, track email sending, and reconcile deliveries.
                    </p>

                    {session && (
                        <p className="purchase-muted" style={{ marginTop: 10 }}>
                            Signed in as {session.user.fullName}
                            {" · "}
                            {session.user.role}
                        </p>
                    )}
                </div>
            </div>

            {success && (
                <Notice type="success" onClose={() => setSuccess("")}>
                    {success}
                </Notice>
            )}

            {error && <Notice type="error">{error}</Notice>}

            <div className="purchase-toolbar">
                <div className="purchase-field">
                    <label htmlFor="purchase-approval-filter">
                        Approval status
                    </label>
                    <select
                        id="purchase-approval-filter"
                        value={approvalStatus}
                        disabled={loading}
                        onChange={(event) => {
                            setApprovalStatus(event.target.value);
                            setPage(1);
                            setLoading(true);
                        }}
                    >
                        <option value="">All statuses</option>
                        <option value="PENDING">Pending</option>
                        <option value="APPROVED">Approved</option>
                        <option value="REJECTED">Rejected</option>
                    </select>
                </div>

                <button
                    type="button"
                    className="purchase-secondary-btn"
                    onClick={refreshOrders}
                    disabled={loading}
                >
                    {loading ? "Refreshing..." : "Refresh"}
                </button>

                {permissions.canManageOrders && (
                    <button
                        type="button"
                        className="purchase-primary-btn"
                        disabled={loading}
                        onClick={() => openDialog("create")}
                    >
                        + Create Order
                    </button>
                )}
            </div>

            {loading ? (
                <div className="purchase-table-card">
                    <div className="purchase-loading">Loading purchase orders...</div>
                </div>
            ) : (
                <>
                    <div className="purchase-list-heading repair-list-heading">
                        <div>
                            <h2>Purchase order list</h2>
                            <p className="purchase-muted">
                                {total} matching orders. Times shown in Bangladesh time.
                            </p>
                        </div>
                    </div>

                    <div className="purchase-table-card">
                        <div className="purchase-table-wrapper">
                            <table className="purchase-table">
                                <thead>
                                    <tr>
                                        <th>Order / Date</th>
                                        <th>Part / Supplier</th>
                                        <th>Quantity</th>
                                        <th>Total</th>
                                        <th>Approval</th>
                                        <th>Email</th>
                                        <th>Fulfillment</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {orders.length === 0 && (
                                        <tr>
                                            <td colSpan={8}>
                                                <div className="purchase-empty">
                                                    No purchase orders match this filter.
                                                </div>
                                            </td>
                                        </tr>
                                    )}

                                    {orders.map((order) => {
                                        const creatorId =
                                            order.createdBy?._id || order.createdBy;

                                        const currentUserId =
                                            session?.user?._id || session?.user?.id;

                                        const isOwnOrder =
                                            String(creatorId) === String(currentUserId);

                                        const approved =
                                            order.approvalStatus === "APPROVED";

                                        const outstanding =
                                            order.outstandingQuantity > 0;

                                        const emailUnresolved =
                                            ["SENDING", "UNKNOWN"].includes(order.emailStatus);

                                        const canReview =
                                            permissions.canReviewOrders &&
                                            order.approvalStatus === "PENDING";

                                        const canSend =
                                            permissions.canManageOrders &&
                                            approved &&
                                            outstanding &&
                                            order.cancelledQuantity === 0 &&
                                            ["NOT_SENT", "FAILED"].includes(order.emailStatus);

                                        const canReceive =
                                            permissions.canManageOrders &&
                                            approved &&
                                            outstanding &&
                                            order.emailStatus === "SENT";

                                        const canCancel =
                                            permissions.canCancelQuantities &&
                                            approved &&
                                            outstanding &&
                                            !emailUnresolved;

                                        return (
                                            <tr key={order._id}>
                                                <td>
                                                    <div className="purchase-order-number">
                                                        {order.orderNumber}
                                                    </div>
                                                    <div className="purchase-muted">
                                                        {formatPurchaseDate(order.createdAt)}
                                                    </div>
                                                </td>

                                                <td>
                                                    <strong>
                                                        {order.part?.name || "Unavailable part"}
                                                    </strong>
                                                    <div className="purchase-muted">
                                                        {order.selectedOffer.supplierName}
                                                    </div>
                                                    {order.selectedOffer.source === "DEMO" && (
                                                        <span className="purchase-badge demo">
                                                            Demo offer
                                                        </span>
                                                    )}
                                                </td>

                                                <td>
                                                    <div>Ordered: {order.orderedQuantity}</div>
                                                    <div>Accepted: {order.acceptedQuantity}</div>
                                                    <div>Cancelled: {order.cancelledQuantity}</div>
                                                    <strong>
                                                        Outstanding: {order.outstandingQuantity}
                                                    </strong>
                                                </td>

                                                <td>
                                                    <strong>
                                                        {formatPurchaseMoney(order.totalMinor)}
                                                    </strong>
                                                </td>

                                                <td>
                                                    <StatusBadge value={order.approvalStatus} />
                                                </td>

                                                <td>
                                                    <StatusBadge value={order.emailStatus} />
                                                    {emailUnresolved && (
                                                        <div className="purchase-muted">
                                                            Check email activity before retrying.
                                                        </div>
                                                    )}
                                                </td>

                                                <td>
                                                    <StatusBadge value={order.fulfillmentStatus} />
                                                </td>

                                                <td>
                                                    <div className="purchase-action-group">
                                                        <button
                                                            type="button"
                                                            className="purchase-text-btn"
                                                            onClick={() => openDialog("history", order)}
                                                        >
                                                            View history
                                                        </button>

                                                        {canReview && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="purchase-text-btn"
                                                                    disabled={isOwnOrder}
                                                                    onClick={() => openDialog("review", order)}
                                                                >
                                                                    Review order
                                                                </button>
                                                                {isOwnOrder && (
                                                                    <span className="purchase-muted">
                                                                        Another reviewer is required.
                                                                    </span>
                                                                )}
                                                            </>
                                                        )}

                                                        {canSend && (
                                                            <button
                                                                type="button"
                                                                className="purchase-text-btn"
                                                                onClick={() => openDialog("send", order)}
                                                            >
                                                                {order.emailStatus === "FAILED"
                                                                    ? "Retry email"
                                                                    : "Send email"}
                                                            </button>
                                                        )}

                                                        {canReceive && (
                                                            <button
                                                                type="button"
                                                                className="purchase-text-btn"
                                                                onClick={() => openDialog("delivery", order)}
                                                            >
                                                                Record delivery
                                                            </button>
                                                        )}

                                                        {canCancel && (
                                                            <button
                                                                type="button"
                                                                className="purchase-text-btn"
                                                                onClick={() => openDialog("cancel", order)}
                                                            >
                                                                Cancel quantity
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {pages > 1 && (
                        <div className="purchase-pagination">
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
                            <span>Page {page} of {pages}</span>
                            <button
                                type="button"
                                disabled={page >= pages}
                                onClick={() => {
                                    setPage((current) => current + 1);
                                    setLoading(true);
                                }}
                            >
                                Next
                            </button>
                        </div>
                    )}
                </>
            )}

            {dialog?.type === "create" && (
                <CreatePurchaseOrderDialog
                    api={api}
                    onClose={closeDialog}
                    onCreated={handleCompleted}
                />
            )}

            {dialog?.type === "review" && (
                <ReviewPurchaseOrderDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onReviewed={handleCompleted}
                />
            )}

            {dialog?.type === "send" && (
                <SendPurchaseOrderDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onSent={handleCompleted}
                />
            )}

            {dialog?.type === "delivery" && (
                <RecordPurchaseDeliveryDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onRecorded={handleCompleted}
                />
            )}

            {dialog?.type === "cancel" && (
                <CancelPurchaseQuantityDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onCancelled={handleCompleted}
                />
            )}

            {dialog?.type === "history" && (
                <PurchaseOrderHistoryDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                />
            )}
        </div>
    );
}