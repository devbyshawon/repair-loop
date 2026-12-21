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
                    <h1>Purchase Orders</h1>
                    <p className="purchase-subtitle">
                        Create and review orders, track email sending, and reconcile deliveries.
                    </p>
                </div>

                {permissions.canManageOrders && (
                    <div className="purchase-header-actions">
                        <button
                            type="button"
                            className="purchase-primary-btn"
                            disabled={loading}
                            onClick={() => openDialog("create")}
                        >
                            Create Order
                        </button>
                    </div>
                )}
            </div>

            {success && (
                <Notice type="success" onClose={() => setSuccess("")}>
                    {success}
                </Notice>
            )}

            {error && <Notice type="error">{error}</Notice>}

            <div className="purchase-toolbar purchase-filter-toolbar">
                <div className="purchase-field purchase-filter-field">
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
                    className="repair-secondary-btn"
                    onClick={refreshOrders}
                    disabled={loading}
                >
                    {loading ? "Refreshing..." : "Refresh"}
                </button>
            </div>

            {loading ? (
                <div className="purchase-table-card">
                    <div className="purchase-loading">Loading purchase orders...</div>
                </div>
            ) : (
                
                <>
                    <div className="inventory-results purchase-results">
                        <strong>{total} matching orders</strong>
                        <span>
                            Showing page {page} of {Math.max(pages, 1)}
                        </span>
                    </div>

                    <section className="repair-list-card purchase-table-card">
                        <div className="repair-list-heading">
                            <div>
                                <h2>Purchase Order List</h2>
                                <p>
                                    Review purchase orders, supplier details and fulfillment status.
                                </p>
                            </div>

                            <span className="inventory-total-pill">
                                {total} orders
                            </span>
                        </div>

                        <div className="repair-table-wrapper purchase-table-wrapper">
                            <table
                                className="repair-table purchase-table"
                                aria-label="Purchase orders"
                            >
                                <thead>
                                    <tr>
                                        <th scope="col">Order / Date</th>
                                        <th scope="col">Part / Supplier</th>
                                        <th scope="col">Quantity</th>
                                        <th scope="col">Total</th>
                                        <th scope="col">Approval</th>
                                        <th scope="col">Email</th>
                                        <th scope="col">Fulfillment</th>
                                        <th scope="col">Actions</th>
                                    </tr>
                                </thead>

                                <tbody>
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
                                                <td data-label="Order / Date">
                                                    <strong className="purchase-order-number">
                                                        {order.orderNumber}
                                                    </strong>
                                                    <div className="purchase-muted">
                                                        {formatPurchaseDate(order.createdAt)}
                                                    </div>
                                                </td>

                                                <td data-label="Part / Supplier">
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

                                                <td data-label="Quantity">
                                                    <div>Ordered: {order.orderedQuantity}</div>
                                                    <div>Accepted: {order.acceptedQuantity}</div>
                                                    <div>Cancelled: {order.cancelledQuantity}</div>
                                                    <strong>
                                                        Outstanding: {order.outstandingQuantity}
                                                    </strong>
                                                </td>

                                                <td data-label="Total">
                                                    <strong>
                                                        {formatPurchaseMoney(order.totalMinor)}
                                                    </strong>
                                                </td>

                                                <td data-label="Approval">
                                                    <StatusBadge value={order.approvalStatus} />
                                                </td>

                                                <td data-label="Email">
                                                    <StatusBadge value={order.emailStatus} />
                                                    {emailUnresolved && (
                                                        <div className="purchase-muted">
                                                            Check email activity before retrying.
                                                        </div>
                                                    )}
                                                </td>

                                                <td data-label="Fulfillment">
                                                    <StatusBadge value={order.fulfillmentStatus} />
                                                </td>

                                                <td data-label="Actions">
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

                                    {orders.length === 0 && (
                                        <tr>
                                            <td colSpan={8} className="inventory-empty-state">
                                                <strong>No purchase orders found</strong>
                                                <span>
                                                    No orders match your current approval filter.
                                                </span>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {pages > 1 && (
                        <nav className="inventory-pagination" aria-label="Purchase order pages">
                            <button
                                type="button"
                                className="repair-secondary-btn"
                                disabled={page <= 1 || loading}
                                onClick={() => {
                                    setLoading(true);
                                    setPage((current) => current - 1);
                                }}
                            >
                                Previous
                            </button>

                            <span>Page {page} of {pages}</span>

                            <button
                                type="button"
                                className="repair-secondary-btn"
                                disabled={page >= pages || loading}
                                onClick={() => {
                                    setLoading(true);
                                    setPage((current) => current + 1);
                                }}
                            >
                                Next
                            </button>
                        </nav>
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