import { useState } from "react";
import { getSession } from "../utils/authSession";
import { approveHeldPayment } from "../services/paymentService";
import "../styles/payment.css";

const HeldPaymentApproval = ({ payment, onApproved }) => {
    const role = getSession()?.user?.role;

    const [confirming, setConfirming] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    if (!["Manager", "Admin"].includes(role)) return null;
    if (payment?.status !== "On Hold") return null;

    const riskTitle = payment?.gatewayResponse?.risk_title;

    const handleConfirmApproval = async () => {
        try {
            setLoading(true);
            setError("");

            const result = await approveHeldPayment(payment._id || payment.id);
            setConfirming(false);
            onApproved?.(
                result.payment,
                result.message || "Held payment approved and reconciled."
            );
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    "Unable to approve this held payment."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="f7-card f7-approval-card">
            <div className="f7-section-heading">
                <div>
                    <span className="f7-eyebrow">Manager / Admin Review</span>
                    <h3>Payment Requires Approval</h3>
                    <p>
                        This verified transaction is on hold. Approving it will
                        reconcile the payment against its invoice.
                    </p>
                </div>
                <span className="f7-status on-hold">On Hold</span>
            </div>

            {riskTitle && (
                <p className="f7-approval-meta">
                    <strong>Gateway review reason:</strong> {riskTitle}
                </p>
            )}

            {error && (
                <div className="f7-alert" role="alert" style={{ marginBottom: 14 }}>
                    {error}
                </div>
            )}

            {confirming ? (
                <div className="f7-confirm-bar">
                    <div>
                        <strong>Confirm held payment approval</strong>
                        <span>
                            This immediately credits the invoice and marks the
                            transaction as Success.
                        </span>
                    </div>
                    <div className="f7-confirm-actions">
                        <button
                            type="button"
                            className="f7-btn-secondary"
                            disabled={loading}
                            onClick={() => setConfirming(false)}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="f7-btn-primary"
                            disabled={loading}
                            onClick={handleConfirmApproval}
                        >
                            {loading ? "Approving..." : "Confirm & Reconcile"}
                        </button>
                    </div>
                </div>
            ) : (
                <div className="f7-form-actions">
                    <button
                        type="button"
                        className="f7-btn-primary"
                        disabled={loading}
                        onClick={() => {
                            setError("");
                            setConfirming(true);
                        }}
                    >
                        Approve Held Payment
                    </button>
                </div>
            )}
        </section>
    );
};

export default HeldPaymentApproval;