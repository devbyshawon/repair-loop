import { useState } from "react";

import {
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

const quantityFields = [
    ["acceptedQuantity", "Accepted quantity"],
    ["damagedQuantity", "Damaged quantity"],
    ["incorrectQuantity", "Incorrect-item quantity"],
    ["shortageQuantity", "Missing quantity"],
];

const initialDateTime = () => {
    const now = new Date();

    return new Date(
        now.getTime() - now.getTimezoneOffset() * 60000
    )
        .toISOString()
        .slice(0, 16);
};

function Notice({ type = "info", children }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            {children}
        </div>
    );
}

export default function RecordPurchaseDeliveryDialog({
    api,
    order,
    onClose,
    onRecorded,
}) {
    const [quantities, setQuantities] = useState({
        acceptedQuantity: "0",
        damagedQuantity: "0",
        incorrectQuantity: "0",
        shortageQuantity: "0",
    });

    const [receivedAt, setReceivedAt] = useState(initialDateTime);
    const [reason, setReason] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        const values = {};

        for (const [field] of quantityFields) {
            const value = Number(quantities[field]);

            if (
                quantities[field].trim() === "" ||
                !Number.isSafeInteger(value) ||
                value < 0
            ) {
                setError(
                    "Every quantity must be a whole number of zero or more."
                );
                return;
            }

            values[field] = value;
        }

        const reportedTotal = Object.values(values).reduce(
            (sum, value) => sum + value,
            0
        );

        if (
            !Number.isSafeInteger(reportedTotal) ||
            reportedTotal <= 0 ||
            reportedTotal > order.outstandingQuantity
        ) {
            setError(
                `The combined quantity must be between 1 and ${order.outstandingQuantity}.`
            );
            return;
        }

        const cleanReason = reason.trim();

        if (!cleanReason || cleanReason.length > 1000) {
            setError("Enter delivery notes of up to 1,000 characters.");
            return;
        }

        const deliveryDate = new Date(receivedAt);

        if (
            !receivedAt ||
            Number.isNaN(deliveryDate.getTime()) ||
            deliveryDate.getTime() > Date.now() ||
            deliveryDate.getTime() < new Date(order.createdAt).getTime()
        ) {
            setError(
                "Choose a delivery time after order creation and no later than now."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.recordDelivery(order._id, {
                ...values,
                reason: cleanReason,
                receivedAt: deliveryDate.toISOString(),
                operationKey,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setNeedsCheck(true);
                setError(
                    `${purchaseErrorMessage(requestError)} Close this dialog and refresh the order and delivery history before another submission.`
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onRecorded(result);
    };

    const disabled = saving || needsCheck;

    return (
        <div className="purchase-modal-backdrop">
            <section
                className="purchase-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="record-delivery-title"
            >
                <header className="purchase-dialog-header">
                    <div>
                        <div className="purchase-eyebrow">Order fulfillment</div>
                        <h2 id="record-delivery-title">Record Purchase Delivery</h2>
                        <p>Record the quantities received and their condition.</p>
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
                        {error && (
                            <Notice type="error">{error}</Notice>
                        )}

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
                                    <dt>Outstanding quantity</dt>
                                    <dd>{order.outstandingQuantity}</dd>
                                </div>
                            </dl>
                        </div>

                        <Notice type="info">
                            Only accepted quantity increases inventory. Damaged,
                            incorrect, and missing quantities remain outstanding until
                            replacements are accepted or a Manager cancels them.
                        </Notice>

                        <p className="purchase-muted">
                            Record each unit in one category for this delivery. For a
                            partial delivery, report only the quantities being checked now.
                        </p>

                        <div className="purchase-form-grid">
                            {quantityFields.map(([field, label]) => (
                                <div className="purchase-field" key={field}>
                                    <label htmlFor={`delivery-${field}`}>{label} *</label>
                                    <input
                                        id={`delivery-${field}`}
                                        required
                                        type="number"
                                        min="0"
                                        max={order.outstandingQuantity}
                                        step="1"
                                        value={quantities[field]}
                                        disabled={disabled}
                                        onChange={(event) =>
                                            setQuantities((current) => ({
                                                ...current,
                                                [field]: event.target.value,
                                            }))
                                        }
                                    />
                                </div>
                            ))}
                        </div>

                        <div className="purchase-field">
                            <label htmlFor="delivery-received-at">
                                Delivery time (your local time) *
                            </label>
                            <input
                                id="delivery-received-at"
                                required
                                type="datetime-local"
                                value={receivedAt}
                                disabled={disabled}
                                onChange={(event) => setReceivedAt(event.target.value)}
                            />
                        </div>

                        <div className="purchase-field">
                            <label htmlFor="delivery-reason">Delivery notes *</label>
                            <textarea
                                id="delivery-reason"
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
                            className="purchase-primary-btn"
                            disabled={disabled || !reason.trim()}
                        >
                            {saving ? "Recording..." : "Record Delivery"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}