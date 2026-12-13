import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSession } from "../utils/authSession";
import { recordManualPayment } from "../services/paymentService";
import { formatBDT } from "../services/invoicingService";
import "../styles/payment.css";

const ManualPaymentSection = ({ invoice }) => {
    const navigate = useNavigate();
    const role = getSession()?.user?.role;

    const [amount, setAmount] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("Cash");
    const [paymentType, setPaymentType] = useState("Partial");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    if (!["Manager", "Admin"].includes(role)) return null;
    if (!invoice || invoice.status === "Void") return null;

    const outstanding = Number(invoice.outstandingAmountPaisa || 0) / 100;

    if (outstanding <= 0) return null;

    const amountNumber = Number(amount);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
            setError("Enter a valid payment amount.");
            return;
        }

        if (Math.round(amountNumber * 100) < 1000) {
            setError("The minimum payment amount is BDT 10.00.");
            return;
        }

        if (Math.round(amountNumber * 100) > Math.round(outstanding * 100)) {
            setError("Payment cannot exceed the outstanding balance.");
            return;
        }

        if (
            ["Full", "Settlement"].includes(paymentType) &&
            Math.round(amountNumber * 100) !== Math.round(outstanding * 100)
        ) {
            setError("Full payment or settlement must equal the outstanding balance.");
            return;
        }

        if (
            ["Deposit", "Partial"].includes(paymentType) &&
            Math.round(amountNumber * 100) >= Math.round(outstanding * 100)
        ) {
            setError("Deposit or partial payment must be less than the outstanding balance.");
            return;
        }

        try {
            setLoading(true);

            const result = await recordManualPayment(
                invoice._id,
                amountNumber,
                paymentMethod,
                paymentType
            );

            const paymentId = result.payment?._id || result.payment?.id;

            if (paymentId) {
                navigate(`/payments/${paymentId}`);
            } else {
                window.location.reload();
            }
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to record the manual payment."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="f7-content-card payment-management-card">
            <div className="f7-section-heading">
                <div>
                    <p className="f7-eyebrow">MANAGER / ADMIN</p>
                    <h2>Record Manual Payment</h2>
                    <p className="f7-muted-text">
                        Record a Cash or Bank Transfer payment for this invoice.
                    </p>
                </div>
            </div>

            <p className="payment-outstanding">
                Outstanding: <strong>{formatBDT(outstanding * 100)}</strong>
            </p>

            <form onSubmit={handleSubmit} className="payment-form">
                <label>
                    Payment Amount (BDT)
                    <input
                        type="number"
                        min="10"
                        step="0.01"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        placeholder="Enter amount"
                        required
                    />
                </label>

                <label>
                    Payment Method
                    <select
                        value={paymentMethod}
                        onChange={(event) => setPaymentMethod(event.target.value)}
                    >
                        <option value="Cash">Cash</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                </label>

                <label>
                    Payment Type
                    <select
                        value={paymentType}
                        onChange={(event) => setPaymentType(event.target.value)}
                    >
                        <option value="Deposit">Deposit</option>
                        <option value="Partial">Partial</option>
                        <option value="Full">Full</option>
                        <option value="Settlement">Settlement</option>
                    </select>
                </label>

                {error && (
                    <p className="f7-error-message" role="alert">
                        {error}
                    </p>
                )}

                <button
                    type="submit"
                    className="f7-primary-button"
                    disabled={loading}
                >
                    {loading ? "Recording..." : "Record Payment"}
                </button>
            </form>
        </section>
    );
};

export default ManualPaymentSection;