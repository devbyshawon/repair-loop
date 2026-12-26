import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getPaymentById } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";
import "../styles/f7-rebuild.css";
import "../styles/payment.css";

const statusMessages = {
    Success: {
        title: "Payment Successful",
        description:
            "Your payment has been verified and applied to your invoice.",
        symbol: "✓",
    },
    "On Hold": {
        title: "Payment Under Review",
        description:
            "Your payment was verified but is held for manual review by a Manager or Admin.",
        symbol: "!",
    },
    Initiated: {
        title: "Payment Processing",
        description:
            "Your payment is still being processed. Please check again shortly.",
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

export default function PaymentResultPage() {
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
                    setPayment(result.payment || null);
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
            <section className="f7-page">
                <div className="f7-result-shell f7-card">
                    <div className="f7-state">
                        <div className="f7-spinner" aria-hidden="true" />
                        <p>Verifying your payment...</p>
                    </div>
                </div>
            </section>
        );
    }

    if (error || !payment) {
        return (
            <section className="f7-page">
                <div className="f7-result-shell f7-card">
                    <div className="f7-alert" role="alert">
                        <h3>Payment Status Unavailable</h3>
                        <p>
                            {error || "We could not retrieve this payment."}
                        </p>
                    </div>
                    <div className="f7-result-actions">
                        <Link to="/invoices" className="f7-btn-primary">
                            View My Invoices
                        </Link>
                        <Link to="/payments" className="f7-btn-secondary">
                            Payment History
                        </Link>
                    </div>
                </div>
            </section>
        );
    }

    const result = statusMessages[payment.status] || {
        title: "Payment Status",
        description: "Please review your transaction details below.",
        symbol: "i",
    };

    const statusClass = String(payment.status || "unknown")
        .toLowerCase()
        .replace(/\s+/g, "-");

    const invoiceId =
        typeof payment.invoice === "object"
            ? payment.invoice?._id
            : payment.invoice;

    const amountPaisa =
        payment.amountPaisa ??
        Math.round(Number(payment.amountBdt || 0) * 100);

    return (
        <section className="f7-page">
            <div className="f7-result-shell f7-card">
                <div className="f7-result-hero">
                    <span
                        className={`f7-result-symbol ${statusClass}`}
                        aria-hidden="true"
                    >
                        {result.symbol}
                    </span>
                    <span className="f7-eyebrow">Payment Result</span>
                    <h1>{result.title}</h1>
                    <p>{result.description}</p>
                </div>

                <div className="f7-info-grid f7-info-grid--2">
                    <div className="f7-info-item">
                        <span>Transaction ID</span>
                        <strong>{payment.transactionId || "—"}</strong>
                    </div>
                    <div className="f7-info-item">
                        <span>Amount</span>
                        <strong className="f7-money">
                            {formatBDT(amountPaisa)}
                        </strong>
                    </div>
                    <div className="f7-info-item">
                        <span>Payment Type</span>
                        <strong>{payment.paymentType || "—"}</strong>
                    </div>
                    <div className="f7-info-item">
                        <span>Status</span>
                        <strong>
                            <span className={`f7-status ${statusClass}`}>
                                {payment.status || "Unknown"}
                            </span>
                        </strong>
                    </div>
                    <div className="f7-info-item">
                        <span>Payment Date</span>
                        <strong>
                            {formatInvoiceDate(
                                payment.paidAt || payment.createdAt
                            )}
                        </strong>
                    </div>
                </div>

                <div className="f7-result-actions">
                    {invoiceId && (
                        <Link
                            to={`/invoices/${invoiceId}`}
                            className="f7-btn-primary"
                        >
                            View Invoice
                        </Link>
                    )}
                    <Link to="/payments" className="f7-btn-secondary">
                        Payment History
                    </Link>
                    <Link to="/invoices" className="f7-btn-ghost">
                        Back to Invoices
                    </Link>
                </div>
            </div>
        </section>
    );
}