import { useState } from "react";
import { getSession } from "../utils/authSession";
import { recordManualPayment } from "../services/paymentService";
import { formatBDT, parseBdtToPaisa } from "../services/invoicingService";
import "../styles/payment.css";

const ManualPaymentSection = ({ invoice, onPaymentRecorded }) => {
    const role = getSession()?.user?.role;
    const outstandingPaisa = Number(invoice?.outstandingAmountPaisa || 0);
    const outstandingBdt = outstandingPaisa / 100;

    const [amount, setAmount] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("Cash");
    const [paymentType, setPaymentType] = useState("Partial");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const isFixedFullAmount = ["Full", "Settlement"].includes(paymentType);
    const displayedAmount = isFixedFullAmount
        ? (Number(invoice?.outstandingAmountPaisa || 0) / 100).toFixed(2)
        : amount;

    if (
        !["Manager", "Admin"].includes(role) ||
        !invoice ||
        invoice.status === "Void" ||
        outstandingPaisa <= 0
    ) {
        return null;
    }

    const handlePaymentTypeChange = (value) => {
        setPaymentType(value);
        setError("");

        if (["Full", "Settlement"].includes(value)) {
            setAmount(outstandingBdt.toFixed(2));
        } else if (["Full", "Settlement"].includes(paymentType)) {
            setAmount("");
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        const amountPaisa = parseBdtToPaisa(displayedAmount);

        if (amountPaisa === null || amountPaisa <= 0) {
            setError(
                "Enter a valid positive BDT amount with up to two decimal places."
            );
            return;
        }

        if (amountPaisa > outstandingPaisa) {
            setError("Payment cannot exceed the outstanding balance.");
            return;
        }

        if (
            ["Full", "Settlement"].includes(paymentType) &&
            amountPaisa !== outstandingPaisa
        ) {
            setError(
                "Full or Settlement payment must clear the entire outstanding balance."
            );
            return;
        }

        if (
            ["Deposit", "Partial"].includes(paymentType) &&
            amountPaisa >= outstandingPaisa
        ) {
            setError(
                "Deposit or partial payment must be less than the outstanding balance. Choose Full or Settlement to clear the invoice."
            );
            return;
        }

        try {
            setLoading(true);

            const result = await recordManualPayment(
                invoice._id,
                amountPaisa / 100,
                paymentMethod,
                paymentType
            );

            setAmount("");
            setPaymentType("Partial");
            onPaymentRecorded?.(
                result.payment,
                result.message || "Manual payment recorded successfully."
            );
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
        <section className="f7-card">
            <div className="f7-section-heading">
                <div>
                    <span className="f7-eyebrow">Manager / Admin</span>
                    <h3>Record Manual Payment</h3>
                    <p>
                        Record a Cash or Bank Transfer payment against this
                        invoice.
                    </p>
                </div>

                <div className="f7-balance-pill">
                    <span>Remaining</span>
                    <strong>{formatBDT(outstandingPaisa)}</strong>
                </div>
            </div>

            <form className="f7-form-stack" onSubmit={handleSubmit}>
                <div className="f7-form-grid f7-form-grid--3">
                    <div className="f7-field">
                        <label htmlFor="f7-manual-method">Payment Method *</label>
                        <select
                            id="f7-manual-method"
                            value={paymentMethod}
                            onChange={(event) =>
                                setPaymentMethod(event.target.value)
                            }
                            disabled={loading}
                        >
                            <option value="Cash">Cash</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                    </div>

                    <div className="f7-field">
                        <label htmlFor="f7-manual-type">Payment Type *</label>
                        <select
                            id="f7-manual-type"
                            value={paymentType}
                            onChange={(event) =>
                                handlePaymentTypeChange(event.target.value)
                            }
                            disabled={loading}
                        >
                            <option value="Partial">Partial</option>
                            <option value="Deposit">Deposit</option>
                            <option value="Full">Full</option>
                            <option value="Settlement">Settlement</option>
                        </select>
                    </div>

                    <div className="f7-field">
                        <label htmlFor="f7-manual-amount">Amount (BDT) *</label>
                        <input
                            id="f7-manual-amount"
                            type="number"
                            min="0.01"
                            max={outstandingBdt.toFixed(2)}
                            step="0.01"
                            value={displayedAmount}                      
                            onChange={(event) => setAmount(event.target.value)}
                            placeholder="0.00"
                            disabled={loading || isFixedFullAmount}
                            required
                        />
                    </div>
                </div>

                {error && (
                    <div className="f7-alert" role="alert">
                        {error}
                    </div>
                )}

                <div className="f7-form-actions">
                    <button
                        type="submit"
                        className="f7-btn-primary"
                        disabled={loading}
                    >
                        {loading ? "Recording..." : "Record Payment"}
                    </button>
                </div>
            </form>
        </section>
    );
};

export default ManualPaymentSection;