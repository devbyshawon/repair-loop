import { useState } from "react";

import {
    formatPurchaseMoney,
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

function Notice({ type = "info", children }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            {children}
        </div>
    );
}

export default function ReviewPurchaseOrderDialog({
    api,
    order,
    onClose,
    onReviewed,
}) {
    const [decision, setDecision] = useState("APPROVED");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || uncertain) return;

        const reviewReason = reason.trim();

        if (!reviewReason || reviewReason.length > 1000) {
            setError("Enter a review reason of up to 1,000 characters.");
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.reviewOrder(order._id, {
                decision,
                reviewReason,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setUncertain(true);
                setError(
                    "The order may have changed. Close this dialog and refresh the order list to check its current status."
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onReviewed(result);
    };

    const disabled = saving || uncertain;

    return (
        <div className="purchase-modal-backdrop">
            <section
                className="purchase-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="review-purchase-title"
            >
                <header className="purchase-dialog-header">
                    <div>
                        <div className="purchase-eyebrow">Manager review</div>
                        <h2 id="review-purchase-title">Review Purchase Order</h2>
                        <p>Approve or reject this purchase order with a reason.</p>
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
                                    <dt>Supplier</dt>
                                    <dd>{order.selectedOffer.supplierName}</dd>
                                </div>
                                <div>
                                    <dt>Quantity</dt>
                                    <dd>{order.orderedQuantity}</dd>
                                </div>
                                <div>
                                    <dt>Total</dt>
                                    <dd>{formatPurchaseMoney(order.totalMinor)}</dd>
                                </div>
                            </dl>
                        </div>

                        <Notice type="info">
                            Approval allows the order to be emailed. Stock changes only
                            when accepted deliveries are recorded.
                        </Notice>

                        <div className="purchase-field">
                            <label htmlFor="purchase-review-decision">Decision *</label>
                            <select
                                id="purchase-review-decision"
                                value={decision}
                                disabled={disabled}
                                onChange={(event) => setDecision(event.target.value)}
                            >
                                <option value="APPROVED">Approve</option>
                                <option value="REJECTED">Reject</option>
                            </select>
                        </div>

                        <div className="purchase-field">
                            <label htmlFor="purchase-review-reason">Review reason *</label>
                            <textarea
                                id="purchase-review-reason"
                                required
                                maxLength={1000}
                                rows={4}
                                value={reason}
                                disabled={disabled}
                                onChange={(event) => setReason(event.target.value)}
                            />
                            <small>Maximum 1,000 characters.</small>
                        </div>
                    </div>

                    <footer className="purchase-dialog-footer">
                        <button
                            type="button"
                            className="purchase-secondary-btn"
                            disabled={saving}
                            onClick={onClose}
                        >
                            {uncertain ? "Close" : "Cancel"}
                        </button>
                        <button
                            type="submit"
                            className={
                                decision === "REJECTED"
                                    ? "purchase-danger-btn"
                                    : "purchase-primary-btn"
                            }
                            disabled={disabled || !reason.trim()}
                        >
                            {saving ? "Saving..." : "Save Decision"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}