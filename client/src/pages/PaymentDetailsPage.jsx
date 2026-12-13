import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getPaymentById } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/payment.css";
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
            <section className="f7-page">
                <div className="f7-state-card">
                    <div className="f7-loader" />
                    <p>Loading transaction details...</p>
                </div>
            </section>
        );
    }

    if (error || !payment) {
        return (
            <section className="f7-page">
                <div className="f7-state-card f7-error">
                    <h3>Payment unavailable</h3>
                    <p>{error || "The requested payment could not be found."}</p>
                    <Link to="/payments" className="f7-primary-button">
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
        <section className="f7-page">
            <div className="f7-details-topbar">
                <Link to="/payments" className="f7-back-link">
                    ← Back to Payment History
                </Link>
            </div>

            <div className="f7-page-header f7-details-header">
                <div>
                    <span className="f7-eyebrow">TRANSACTION DETAILS</span>
                    <h1>{payment.transactionId || "Payment Details"}</h1>
                    <p>
                        Recorded on{" "}
                        {formatInvoiceDate(payment.createdAt)}
                    </p>
                </div>

                <span className={`f7-status f7-large-status ${statusClass}`}>
                    {payment.status}
                </span>
            </div>

            <div className="f7-details-grid">
                <div className="f7-detail-card">
                    <span>Payment Amount</span>
                    <strong>
                        {formatBDT(
                            payment.amountPaisa ??
                            Math.round(Number(payment.amountBdt || 0) * 100)
                        )}
                    </strong>
                </div>

                <div className="f7-detail-card">
                    <span>Payment Type</span>
                    <strong>{payment.paymentType || "—"}</strong>
                </div>

                <div className="f7-detail-card">
                    <span>Payment Method</span>
                    <strong>{payment.paymentMethod || "—"}</strong>
                </div>
            </div>

            <div className="f7-content-card">
                <div className="f7-card-heading">
                    <div>
                        <h2>Transaction Information</h2>
                        <p>Recorded payment and gateway information.</p>
                    </div>
                </div>

                <div className="f7-information-grid">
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
                        <strong><HeldPaymentApproval payment={payment} /></strong>
                    </div>

                </div>
            </div>

            {invoice && (
                <div className="f7-content-card">
                    <div className="f7-card-heading">
                        <div>
                            <h2>Associated Invoice</h2>
                            <p>Invoice linked to this transaction.</p>
                        </div>
                    </div>

                    <div className="f7-information-grid">
                        <div>
                            <span>Invoice Number</span>
                            <strong>{invoice.invoiceNumber || "—"}</strong>
                        </div>

                        <div>
                            <span>Invoice Total</span>
                            <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                        </div>

                        <div>
                            <span>Amount Paid</span>
                            <strong>{formatBDT(invoice.paidAmountPaisa)}</strong>
                        </div>

                        <div>
                            <span>Outstanding Balance</span>
                            <strong>{formatBDT(invoice.outstandingAmountPaisa)}</strong>
                        </div>

                        <div>
                            <span>Invoice Status</span>
                            <strong>{invoice.status || "—"}</strong>
                        </div>
                    </div>

                    {invoice._id && (
                        <Link
                            to={`/invoices/${invoice._id}`}
                            className="f7-primary-button f7-payment-invoice-link"
                        >
                            View Invoice
                        </Link>
                    )}
                </div>
            )}
        </section>
    );
};

export default PaymentDetailsPage;
