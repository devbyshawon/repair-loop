import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { getPaymentById } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/payment.css";
import "../styles/f7-rebuild.css";

const statusMessages = {
    Success: {
        title: "Payment Successful",
        description: "Your payment has been verified and applied to your invoice.",
        symbol: "✓",
    },
    "On Hold": {
        title: "Payment Under Review",
        description: "Your payment was verified but is being held for manual review.",
        symbol: "!",
    },
    Initiated: {
        title: "Payment Processing",
        description: "Your payment is still being processed. Please check again shortly.",
        symbol: "…",
    },
    Pending: {
        title: "Payment Pending",
        description: "Your payment has not yet reached a final status.",
        symbol: "…",
    },
    Failed: {
        title: "Payment Failed",
        description: "The payment gateway did not complete your payment.",
        symbol: "×",
    },
    Cancelled: {
        title: "Payment Cancelled",
        description: "The payment process was cancelled.",
        symbol: "×",
    },
};

const PaymentResultPage = () => {
    const [searchParams] = useSearchParams();
    const paymentId = searchParams.get("paymentId");

    const [payment, setPayment] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        const loadPayment = async () => {
            if (!paymentId) {
                setError("The payment reference is missing.");
                setLoading(false);
                return;
            }

            try {
                const result = await getPaymentById(paymentId);

                if (active) {
                    setPayment(result.payment);
                    setError("");
                }
            } catch (err) {
                if (active) {
                    setError(
                        err.response?.data?.message ||
                        "Unable to verify this payment record."
                    );
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadPayment();

        return () => {
            active = false;
        };
    }, [paymentId]);

    if (loading) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-case-card repair-list-card">
                    <p>Verifying your payment...</p>
                </div>
            </section>
        );
    }

    if (error || !payment) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <div className="repair-alert" role="alert">
                        <h3>Payment Status Unavailable</h3>
                        <p>
                            {error || "We couldn't retrieve this payment."}
                        </p>
                    </div>
                    <Link to="/invoices" className="repair-primary-btn">
                        View My Invoices
                    </Link>
                </div>
            </section>
        );
    }

    const result = statusMessages[payment.status] || {
        title: "Payment Status",
        description: "Please check your payment details.",
        symbol: "i",
    };

    const statusClass = payment.status.toLowerCase().replace(/\s+/g, "-");

    const invoiceId =
        typeof payment.invoice === "object"
            ? payment.invoice?._id
            : payment.invoice;

    return (
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <div className="intake-assessment-card">
                <header className="intake-page-header repair-page-header">
                    <div>
                        <span className="intake-eyebrow">PAYMENT RESULT</span>
                        <h1>{result.title}</h1>
                        <p>{result.description}</p>
                    </div>
                    <span className={`intake-status ${statusClass}`}>
                        {result.symbol}
                    </span>
                </header>

                <div className="intake-section-heading">
                    <div>
                        <h2>Transaction Summary</h2>
                        <p>Details of your payment transaction.</p>
                    </div>
                </div>

                <div className="intake-form-grid">
                    <div>
                        <span>Transaction ID</span>
                        <strong>{payment.transactionId || "—"}</strong>
                    </div>
                    <div>
                        <span>Amount</span>
                        <strong>
                            {formatBDT(
                                payment.amountPaisa ??
                                Math.round(Number(payment.amountBdt || 0) * 100)
                            )}
                        </strong>
                    </div>
                    <div>
                        <span>Payment Type</span>
                        <strong>{payment.paymentType || "—"}</strong>
                    </div>
                    <div>
                        <span>Payment Status</span>
                        <strong>
                            <span className={`intake-status ${statusClass}`}>
                                {payment.status}
                            </span>
                        </strong>
                    </div>
                    <div>
                        <span>Payment Date</span>
                        <strong>
                            {formatInvoiceDate(
                                payment.paidAt || payment.createdAt
                            )}
                        </strong>
                    </div>
                </div>

                <div className="intake-form-actions">
                    {invoiceId && (
                        <Link
                            to={`/invoices/${invoiceId}`}
                            className="repair-primary-btn"
                        >
                            View Invoice
                        </Link>
                    )}

                    <Link
                        to="/invoices"
                        className="repair-secondary-btn"
                    >
                        Back to Invoices
                    </Link>
                </div>
            </div>
        </section>
    );
};

export default PaymentResultPage;