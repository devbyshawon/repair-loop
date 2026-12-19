import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getPaymentById } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/payment.css";
import "../styles/f7-rebuild.css";
import HeldPaymentApproval from "../components/HeldPaymentApproval";

const PaymentDetailsPage = () => {
    const { id } = useParams();

    const [payment, setPayment] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        const loadPayment = async () => {
            try {
                setLoading(true);
                setError("");

                const result = await getPaymentById(id);

                if (active) {
                    setPayment(result.payment);
                }
            } catch (err) {
                if (active) {
                    setError(
                        err.response?.data?.message ||
                        "Unable to retrieve this payment."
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
    }, [id]);

    if (loading) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-case-card repair-list-card">
                    <p>Loading transaction details...</p>
                </div>
            </section>
        );
    }

    if (error || !payment) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <div className="repair-alert" role="alert">
                        <h3>Payment unavailable</h3>
                        <p>
                            {error ||
                                "The requested payment could not be found."}
                        </p>
                    </div>

                    <Link to="/payments" className="repair-primary-btn">
                        Back to Payment History
                    </Link>
                </div>
            </section>
        );
    }

    const invoice =
        payment.invoice && typeof payment.invoice === "object"
            ? payment.invoice
            : null;

    const statusClass = String(payment.status || "")
        .toLowerCase()
        .replace(/\s+/g, "-");

    return (
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <div className="repair-page-header">
                <Link to="/payments" className="repair-secondary-btn">
                    ← Back to Payment History
                </Link>
            </div>

            <header className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">
                        TRANSACTION DETAILS
                    </span>
                    <h1>{payment.transactionId || "Payment Details"}</h1>
                    <p>
                        Recorded on {formatInvoiceDate(payment.createdAt)}
                    </p>
                </div>

                <span className={`intake-status ${statusClass}`}>
                    {payment.status || "Unknown"}
                </span>
            </header>

            <div className="intake-stats">
                <div className="intake-stat-card">
                    <span>Payment Amount</span>
                    <strong>
                        {formatBDT(
                            payment.amountPaisa ??
                            Math.round(Number(payment.amountBdt || 0) * 100)
                        )}
                    </strong>
                </div>

                <div className="intake-stat-card">
                    <span>Payment Type</span>
                    <strong>{payment.paymentType || "—"}</strong>
                </div>

                <div className="intake-stat-card">
                    <span>Payment Method</span>
                    <strong>{payment.paymentMethod || "—"}</strong>
                </div>
            </div>

            <div className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <h2>Transaction Information</h2>
                        <p>Recorded payment and gateway information.</p>
                    </div>
                </div>

                <div className="intake-form-grid">
                    <div>
                        <span>Transaction ID</span>
                        <strong>{payment.transactionId || "—"}</strong>
                    </div>

                    <div>
                        <span>Gateway Transaction ID</span>
                        <strong>{payment.gatewayTransactionId || "—"}</strong>
                    </div>

                    <div>
                        <span>Payment Status</span>
                        <strong>{payment.status || "—"}</strong>
                    </div>

                    <div>
                        <span>Currency</span>
                        <strong>{payment.currency || "BDT"}</strong>
                    </div>

                    <div>
                        <span>Created At</span>
                        <strong>{formatInvoiceDate(payment.createdAt)}</strong>
                    </div>

                    <div>
                        <span>Verified At</span>
                        <strong>{formatInvoiceDate(payment.verifiedAt)}</strong>
                    </div>

                    <div>
                        <span>Paid At</span>
                        <strong>{formatInvoiceDate(payment.paidAt)}</strong>
                    </div>

                    <div>
                        <span>Payment Approval</span>
                        <strong>
                            {payment.status === "On Hold"
                                ? "Requires approval"
                                : "—"}
                        </strong>
                    </div>
                </div>
            </div>

            {payment.status === "On Hold" && (
                <HeldPaymentApproval payment={payment} />
            )}

            {invoice && (
                <div className="intake-assessment-card">
                    <div className="intake-section-heading">
                        <div>
                            <h2>Associated Invoice</h2>
                            <p>Invoice linked to this transaction.</p>
                        </div>
                    </div>

                    <div className="intake-form-grid">
                        <div>
                            <span>Invoice Number</span>
                            <strong>{invoice.invoiceNumber || "—"}</strong>
                        </div>

                        <div>
                            <span>Invoice Total</span>
                            <strong>
                                {formatBDT(invoice.totalAmountPaisa)}
                            </strong>
                        </div>

                        <div>
                            <span>Amount Paid</span>
                            <strong>
                                {formatBDT(invoice.paidAmountPaisa)}
                            </strong>
                        </div>

                        <div>
                            <span>Outstanding Balance</span>
                            <strong>
                                {formatBDT(invoice.outstandingAmountPaisa)}
                            </strong>
                        </div>

                        <div>
                            <span>Invoice Status</span>
                            <strong>{invoice.status || "—"}</strong>
                        </div>
                    </div>

                    {invoice._id && (
                        <div className="intake-form-actions">
                            <Link
                                to={`/invoices/${invoice._id}`}
                                className="repair-primary-btn"
                            >
                                View Invoice
                            </Link>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

export default PaymentDetailsPage;