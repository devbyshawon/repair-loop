import { useState } from "react";

import {
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

function Notice({ type = "info", children }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            {children}
        </div>
    );
}

export default function CancelPurchaseQuantityDialog({
    api,
    order,
    onClose,
    onCancelled,
}) {
    const [quantity, setQuantity] = useState("");
    const [reason, setReason] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        const cancelledQuantity = Number(quantity);
        const cleanReason = reason.trim();

        if (
            quantity.trim() === "" ||
            !Number.isSafeInteger(cancelledQuantity) ||
            cancelledQuantity <= 0 ||
            cancelledQuantity > order.outstandingQuantity
        ) {
            setError(
                `Enter a whole-number quantity between 1 and ${order.outstandingQuantity}.`
            );
            return;
        }

        if (!cleanReason || cleanReason.length > 1000) {
            setError(
                "Enter a cancellation reason of up to 1,000 characters."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.cancelQuantity(order._id, {
                quantity: cancelledQuantity,
                reason: cleanReason,
                operationKey,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setNeedsCheck(true);
                setError(
                    `${purchaseErrorMessage(requestError)} Close this dialog and refresh the order and cancellation history before another submission.`
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onCancelled(result);
    };

    const disabled = saving || needsCheck;

    return (
        <div className="purchase-modal-backdrop">
            <section
                className="purchase-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="cancel-quantity-title"
            >
                <header className="purchase-dialog-header">
                    <div>
                        <div className="purchase-eyebrow">Order fulfillment</div>
                        <h2 id="cancel-quantity-title">
                            Cancel Outstanding Quantity
                        </h2>
                    </div>
                    <button
                        type="button"
                        className="purchase-dialog-close"
                        onClick={onClose}
                        disabled={saving}
                        aria-label="Close dialog"
                    >
                        ×
                    </button>
                </header>

                <form className="purchase-form" onSubmit={handleSubmit}>
                    <div className="purchase-dialog-content">
                        {error && <Notice type="error">{error}</Notice>}

                        <div className="purchase-detail-card">
                            <h3>Order details</h3>
                            <dl className="purchase-detail-list">
                                <div>
                                    <dt>Order</dt>
                                    <dd>{order.orderNumber}</dd>
                                </div>
                                <div>
                                    <dt>Part</dt>
                                    <dd>{order.part?.name || "Unavailable"}</dd>
                                </div>
                                <div>
                                    <dt>Ordered</dt>
                                    <dd>{order.orderedQuantity}</dd>
                                </div>
                                <div>
                                    <dt>Accepted</dt>
                                    <dd>{order.acceptedQuantity}</dd>
                                </div>
                                <div>
                                    <dt>Already cancelled</dt>
                                    <dd>{order.cancelledQuantity}</dd>
                                </div>
                                <div>
                                    <dt>Outstanding</dt>
                                    <dd>{order.outstandingQuantity}</dd>
                                </div>
                            </dl>
                        </div>

                        <Notice type="warning">
                            The cancelled quantity will no longer be expected for this
                            order. Existing inventory and previously accepted deliveries
                            remain unchanged.
                        </Notice>

                        {order.emailStatus !== "SENT" && (
                            <Notice type="info">
                                This order has not been confirmed as sent. Cancelling any
                                quantity prevents emailing its original terms. Cancel the
                                entire outstanding quantity if you are abandoning this order.
                            </Notice>
                        )}

                        <div className="purchase-field">
                            <label htmlFor="cancel-order-quantity">
                                Quantity to cancel *
                            </label>
                            <input
                                id="cancel-order-quantity"
                                required
                                type="number"
                                min="1"
                                max={order.outstandingQuantity}
                                step="1"
                                value={quantity}
                                disabled={disabled}
                                onChange={(event) => setQuantity(event.target.value)}
                            />
                            <small>
                                Enter a value from 1 to {order.outstandingQuantity}.
                            </small>
                        </div>

                        <div className="purchase-field">
                            <label htmlFor="cancel-order-reason">
                                Cancellation reason *
                            </label>
                            <textarea
                                id="cancel-order-reason"
                                required
                                maxLength={1000}
                                rows={4}
                                value={reason}
                                disabled={disabled}
                                onChange={(event) => setReason(event.target.value)}
                            />
                        </div>
                    </div>

                    <footer className="purchase-dialog-footer">
                        <button
                            type="button"
                            className="purchase-secondary-btn"
                            disabled={saving}
                            onClick={onClose}
                        >
                            {needsCheck ? "Close" : "Cancel"}
                        </button>
                        <button
                            type="submit"
                            className="purchase-danger-btn"
                            disabled={
                                disabled ||
                                !quantity.trim() ||
                                !reason.trim()
                            }
                        >
                            {saving ? "Cancelling..." : "Confirm Cancellation"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}