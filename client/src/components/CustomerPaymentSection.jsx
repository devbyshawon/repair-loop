import { useState } from "react";
import { initiatePayment } from "../services/paymentService";
import { formatBDT } from "../services/invoicingService";
import { getSession } from "../utils/authSession";

import "../styles/payment.css";
import "../styles/f7-rebuild.css";

const CustomerPaymentSection = ({ invoice }) => {
    const role = getSession()?.user?.role;

    const outstandingPaisa = Number(invoice.outstandingAmountPaisa || 0);
    const outstandingBdt = outstandingPaisa / 100;

    const [paymentType, setPaymentType] = useState("Full");
    const [amount, setAmount] = useState(outstandingBdt.toFixed(2));
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    if (role !== "Customer" || invoice.status === "Void") {
        return null;
    }

    const handlePaymentTypeChange = (value) => {
        setPaymentType(value);
        setError("");

        if (value === "Full") {
            setAmount(outstandingBdt.toFixed(2));
        } else {
            setAmount("");
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        const amountNumber = Number(amount);
        const amountPaisa = Math.round(amountNumber * 100);

        if (!amount || !Number.isFinite(amountNumber)) {
            setError("Please enter a valid payment amount.");
            return;
        }

        if (amountPaisa < 1000) {
            setError("The minimum online payment is BDT 10.00.");
            return;
        }

        if (amountPaisa > outstandingPaisa) {
            setError("Payment cannot exceed the outstanding balance.");
            return;
        }

        if (
            paymentType === "Full" &&
            amountPaisa !== outstandingPaisa
        ) {
            setError("Full payment must equal the outstanding balance.");
            return;
        }

        if (
            paymentType !== "Full" &&
            amountPaisa >= outstandingPaisa
        ) {
            setError(
                "Deposit or partial payment must be less than the outstanding balance."
            );
            return;
        }

        try {
            setLoading(true);

            const result = await initiatePayment(
                invoice._id,
                amountNumber,
                paymentType
            );

            if (!result.gatewayPageURL) {
                throw new Error(
                    "The payment gateway did not return a checkout URL."
                );
            }

            window.location.assign(result.gatewayPageURL);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                "Unable to initiate payment. Please try again."
            );
            setLoading(false);
        }
    };

    if (outstandingPaisa <= 0) {
        return null;
    }

    return (
        <section className="intake-assessment-card">
            <div className="intake-section-heading">
                <div>
                    <span className="intake-eyebrow">ONLINE PAYMENT</span>
                    <h2>Pay Your Invoice</h2>
                    <p>
                        Complete your payment securely through SSLCOMMERZ.
                    </p>
                </div>
                <div className="intake-stat-card">
                    <span>Outstanding Balance</span>
                    <strong>{formatBDT(outstandingPaisa)}</strong>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="intake-form-grid">
                    <div className="repair-field">
                        <label htmlFor="paymentType">Payment Type *</label>
                        <select
                            id="paymentType"
                            value={paymentType}
                            onChange={(event) =>
                                handlePaymentTypeChange(event.target.value)
                            }
                            disabled={loading}
                        >
                            <option value="Full">Full Payment</option>
                            <option value="Deposit">Deposit</option>
                            <option value="Partial">Partial Payment</option>
                        </select>
                    </div>

                    <div className="repair-field">
                        <label htmlFor="paymentAmount">
                            Amount (BDT) *
                        </label>
                        <input
                            id="paymentAmount"
                            type="number"
                            min="10"
                            max={outstandingBdt}
                            step="0.01"
                            value={amount}
                            onChange={(event) => setAmount(event.target.value)}
                            placeholder="Enter payment amount"
                            disabled={loading || paymentType === "Full"}
                            required
                        />
                        {paymentType === "Full" && (
                            <small>
                                Full payment automatically uses the
                                outstanding balance.
                            </small>
                        )}
                    </div>
                </div>

                {error && (
                    <div className="repair-alert" role="alert">
                        {error}
                    </div>
                )}

                <div className="intake-form-actions">
                    <button
                        type="submit"
                        className="repair-primary-btn"
                        disabled={loading || outstandingPaisa < 1000}
                    >
                        {loading ? "Connecting to SSLCOMMERZ..." : "Pay Now"}
                    </button>
                </div>

                <p>
                    You will be redirected to the SSLCOMMERZ hosted checkout
                    to complete your payment.
                </p>
            </form>
        </section>
    );
};

export default CustomerPaymentSection;