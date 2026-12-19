import { useState } from "react";
import { getSession } from "../utils/authSession";
import { approveHeldPayment } from "../services/paymentService";

import "../styles/payment.css";
import "../styles/f7-rebuild.css";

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
        <section className="intake-assessment-card">
            <div className="intake-section-heading">
                <div>
                    <span className="intake-eyebrow">MANAGER / ADMIN</span>
                    <h2>Payment Requires Approval</h2>
                    <p>
                        This transaction is currently on hold. Approving it
                        will reconcile the payment with its invoice.
                    </p>
                </div>
                <span className="intake-status on-hold">
                    On Hold
                </span>
            </div>

            {error && (
                <div className="repair-alert" role="alert">
                    {error}
                </div>
            )}

            {success && (
                <div className="intake-success">
                    <p>{success}</p>
                    <button
                        type="button"
                        className="repair-primary-btn"
                        onClick={() => window.location.reload()}
                    >
                        Refresh Transaction
                    </button>
                </div>
            )}

            {!success && (
                <div className="intake-form-actions">
                    <button
                        type="button"
                        className="repair-primary-btn"
                        onClick={handleApproval}
                        disabled={loading}
                    >
                        {loading ? "Approving..." : "Approve Held Payment"}
                    </button>
                </div>
            )}
        </section>
    );
};

export default HeldPaymentApproval;