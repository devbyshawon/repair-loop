import { useState } from "react";
import { initiatePayment } from "../services/paymentService";
import { formatBDT, parseBdtToPaisa } from "../services/invoicingService";
import { getSession } from "../utils/authSession";
import "../styles/payment.css";

const CustomerPaymentSection = ({ invoice }) => {
    const role = getSession()?.user?.role;
    const outstandingPaisa = Number(invoice?.outstandingAmountPaisa || 0);
    const outstandingBdt = outstandingPaisa / 100;

    const [paymentType, setPaymentType] = useState("Full");
    const [amount, setAmount] = useState(outstandingBdt.toFixed(2));
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const displayedAmount = paymentType === "Full" ? outstandingBdt.toFixed(2) : amount;

    if (
        role !== "Customer" ||
        !invoice ||
        invoice.status === "Void" ||
        outstandingPaisa <= 0
    ) {
        return null;
    }

    const belowGatewayMinimum = outstandingPaisa < 1000;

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

        const amountPaisa = parseBdtToPaisa(displayedAmount);

        if (amountPaisa === null || amountPaisa <= 0) {
            setError(
                "Enter a valid payment amount in BDT with up to two decimal places."
            );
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

        if (paymentType === "Full" && amountPaisa !== outstandingPaisa) {
            setError("Full payment must equal the outstanding balance.");
            return;
        }



        if (paymentType !== "Full" && amountPaisa >= outstandingPaisa) {
            setError(
                "Deposit or partial payment must be less than the outstanding balance."
            );
            return;
        }

        try {
            setLoading(true);

            const result = await initiatePayment(
                invoice._id,
                amountPaisa / 100,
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

    return (
        <section className="f7-card">
            <div className="f7-section-heading">
                <div>
                    <span className="f7-eyebrow">Online Payment</span>
                    <h3>Pay Your Invoice</h3>
                    <p>Complete your payment securely through SSLCOMMERZ.</p>
                </div>

                <div className="f7-balance-pill">
                    <span>Outstanding</span>
                    <strong>{formatBDT(outstandingPaisa)}</strong>
                </div>
            </div>

            {belowGatewayMinimum ? (
                <div className="f7-banner-info">
                    Online SSLCOMMERZ payments require a minimum of BDT 10.00.
                    Please settle the remaining{" "}
                    <strong>{formatBDT(outstandingPaisa)}</strong> via Cash or
                    Bank Transfer with a Manager or Admin.
                </div>
            ) : (
                <form className="f7-form-stack" onSubmit={handleSubmit}>
                    <div className="f7-form-grid">
                        <div className="f7-field">
                            <label htmlFor="f7-online-payment-type">
                                Payment Type *
                            </label>
                            <select
                                id="f7-online-payment-type"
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

                        <div className="f7-field">
                            <label htmlFor="f7-online-payment-amount">
                                Amount (BDT) *
                            </label>
                            <input
                                id="f7-online-payment-amount"
                                type="number"
                                min="10"
                                max={outstandingBdt.toFixed(2)}
                                step="0.01"
                                value={displayedAmount}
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
                        <div className="f7-alert" role="alert">
                            {error}
                        </div>
                    )}

                    <div className="f7-form-actions">
                        <p className="f7-payment-note" style={{ marginRight: "auto" }}>
                            You will be redirected to the SSLCOMMERZ hosted
                            checkout.
                        </p>
                        <button
                            type="submit"
                            className="f7-btn-primary"
                            disabled={loading}
                        >
                            {loading ? "Connecting to SSLCOMMERZ..." : "Pay Now"}
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
};

export default CustomerPaymentSection;