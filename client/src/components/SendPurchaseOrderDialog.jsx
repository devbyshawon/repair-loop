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

export default function SendPurchaseOrderDialog({
    api,
    order,
    onClose,
    onSent,
}) {
    const [operationKey] = useState(() => crypto.randomUUID());
    const [sending, setSending] = useState(false);
    const [attempted, setAttempted] = useState(false);
    const [error, setError] = useState("");

    const handleSend = async () => {
        if (sending || attempted) return;

        setSending(true);
        setAttempted(true);
        setError("");

        let result;

        try {
            result = await api.sendOrderEmail(order._id, {
                operationKey,
            });
        } catch (requestError) {
            const data = requestError.response?.data;

            if (data?.attempt?.status === "UNKNOWN") {
                setError(
                    "The sending result is uncertain. Check email activity before attempting another send."
                );
            } else if (data?.attempt?.status === "FAILED") {
                setError(
                    `${data.message || "Email sending failed."} Close this dialog and refresh the order before retrying.`
                );
            } else if (!requestError.response) {
                setError(
                    "The sending result could not be confirmed. Close this dialog and refresh the order. Check email activity before retrying."
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSending(false);
            return;
        }

        setSending(false);
        onSent(result);
    };

    return (
        <div className="purchase-modal-backdrop">
            <section
                className="purchase-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="send-purchase-title"
            >
                <header className="purchase-dialog-header">
                    <div>
                        <div className="purchase-eyebrow">Supplier communication</div>
                        <h2 id="send-purchase-title">Send Purchase Order</h2>
                        <p>Review the order information before sending.</p>
                    </div>
                    <button
                        type="button"
                        className="purchase-dialog-close"
                        onClick={onClose}
                        disabled={sending}
                        aria-label="Close dialog"
                    >
                        ×
                    </button>
                </header>

                <div className="purchase-dialog-content">
                    {error && (
                        <Notice type="error">{error}</Notice>
                    )}

                    <Notice type="info">
                        This demonstration order will be emailed through Resend to the
                        test inbox configured on the server. It will not be sent to a
                        real supplier.
                    </Notice>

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

                    <p className="purchase-summary">
                        Sending an email does not change inventory. Resend acceptance
                        confirms submission to the provider; it does not guarantee
                        inbox delivery.
                    </p>
                </div>

                <footer className="purchase-dialog-footer">
                    <button
                        type="button"
                        className="purchase-secondary-btn"
                        disabled={sending}
                        onClick={onClose}
                    >
                        Close
                    </button>
                    <button
                        type="button"
                        className="purchase-primary-btn"
                        disabled={sending || attempted}
                        onClick={handleSend}
                    >
                        {sending ? "Sending..." : "Send Email"}
                    </button>
                </footer>
            </section>
        </div>
    );
}