import { useState } from "react";
import { getSession } from "../utils/authSession";
import { approveHeldPayment } from "../services/paymentService";

const HeldPaymentApproval = ({ payment }) => {
    const role = getSession()?.user?.role;

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    if (!["Manager", "Admin"].includes(role)) return null;
    if (payment?.status !== "On Hold") return null;

    const handleApproval = async () => {
        const confirmed = window.confirm(
            "Approve this held payment and reconcile it with the invoice?"
        );

        if (!confirmed) return;

        try {
            setLoading(true);
            setError("");
            setSuccess("");

            const result = await approveHeldPayment(
                payment._id || payment.id
            );

            setSuccess(
                result.message || "Payment approved successfully."
            );
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to approve this payment."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="payment-approval-panel">
            <h3>Payment Requires Approval</h3>
            <p className="f7-muted-text">
                This transaction is currently on hold. Approving it will
                reconcile the payment with its invoice.
            </p>

            {error && (
                <p className="f7-error-message" role="alert">{error}</p>
            )}

            {success && (
                <div className="payment-approval-success">
                    <p>{success}</p>
                    <button
                        type="button"
                        className="f7-primary-button"
                        onClick={() => window.location.reload()}
                    >
                        Refresh Transaction
                    </button>
                </div>
            )}

            {!success && (
                <button
                    type="button"
                    className="f7-primary-button"
                    onClick={handleApproval}
                    disabled={loading}
                >
                    {loading ? "Approving..." : "Approve Held Payment"}
                </button>
            )}
        </section>
    );
};

export default HeldPaymentApproval;