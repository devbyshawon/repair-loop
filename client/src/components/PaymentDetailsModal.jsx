import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getPaymentById } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";
import HeldPaymentApproval from "./HeldPaymentApproval";
import "../styles/f7-rebuild.css";
import "../styles/payment.css";

const PaymentDetailsModal = ({
    paymentId,
    onClose,
    onApproved,
    onViewInvoice,
    nested = false,
    closeOnEscape = true,
}) => {
    const navigate = useNavigate();

    const [payment, setPayment] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [feedback, setFeedback] = useState("");

    const loadPayment = useCallback(async () => {
        if (!paymentId) return;

        try {
            setLoading(true);
            setError("");

            const result = await getPaymentById(paymentId);
            setPayment(result.payment || null);
        } catch (err) {
            setPayment(null);
            setError(
                err.response?.data?.message ||
                    "Unable to retrieve this payment record."
            );
        } finally {
            setLoading(false);
        }
    }, [paymentId]);

    useEffect(() => {
        setFeedback("");
        loadPayment();
    }, [loadPayment]);

    useEffect(() => {
        if (!closeOnEscape) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                event.preventDefault();
                onClose();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [closeOnEscape, onClose]);

    const handleApprovalSuccess = async (_updatedPayment, message) => {
        setFeedback(message || "Held payment approved and reconciled.");
        await loadPayment();
        onApproved?.(message);
    };

    const invoice =
        payment?.invoice && typeof payment.invoice === "object"
            ? payment.invoice
            : null;
    const invoiceId = invoice?._id || (typeof payment?.invoice === "string" ? payment.invoice : null);

    const statusClass = String(payment?.status || "unknown")
        .toLowerCase()
        .replace(/\s+/g, "-");

    const amountPaisa =
        payment?.amountPaisa ??
        Math.round(Number(payment?.amountBdt || 0) * 100);

    const handleOpenInvoice = () => {
        if (!invoiceId) return;

        if (onViewInvoice) {
            onViewInvoice(invoiceId);
        } else {
            onClose();
            navigate(`/invoices/${invoiceId}`);
        }
    };

    return (
        <div
            className={`f7-modal-backdrop${
                nested ? " f7-modal-backdrop--nested" : ""
            }`}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                className="f7-modal f7-modal--wide"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f7-payment-modal-title"
            >
                <header className="f7-modal-header">
                    <div>
                        <span className="f7-eyebrow">Transaction Details</span>
                        <h2 id="f7-payment-modal-title">
                            {payment?.transactionId || "Payment Details"}
                        </h2>
                        <p>
                            {payment
                                ? `Recorded on ${formatInvoiceDate(
                                      payment.createdAt
                                  )}`
                                : "Loading recorded transaction information."}
                        </p>
                    </div>

                    <div className="f7-modal-header-right">
                        {payment && (
                            <span className={`f7-status ${statusClass}`}>
                                {payment.status || "Unknown"}
                            </span>
                        )}
                        <button
                            type="button"
                            className="f7-modal-close"
                            onClick={onClose}
                            aria-label="Close payment details"
                        >
                            ×
                        </button>
                    </div>
                </header>

                <div className="f7-modal-body">
                    {feedback && (
                        <div className="f7-banner-success" role="status">
                            <span>{feedback}</span>
                            <button
                                type="button"
                                className="f7-banner-close"
                                onClick={() => setFeedback("")}
                                aria-label="Dismiss message"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    {loading ? (
                        <div className="f7-state">
                            <div className="f7-spinner" aria-hidden="true" />
                            <p>Loading transaction details...</p>
                        </div>
                    ) : error || !payment ? (
                        <div className="f7-alert" role="alert">
                            <h3>Payment unavailable</h3>
                            <p>
                                {error ||
                                    "The requested payment could not be found."}
                            </p>
                            <div className="f7-alert-actions">
                                <button
                                    type="button"
                                    className="f7-btn-secondary"
                                    onClick={loadPayment}
                                >
                                    Try Again
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="f7-stats">
                                <div className="f7-stat-card">
                                    <span>Payment Amount</span>
                                    <strong>{formatBDT(amountPaisa)}</strong>
                                </div>
                                <div className="f7-stat-card">
                                    <span>Payment Type</span>
                                    <strong>{payment.paymentType || "—"}</strong>
                                </div>
                                <div className="f7-stat-card">
                                    <span>Method</span>
                                    <strong>
                                        {payment.paymentMethod || "—"}
                                    </strong>
                                </div>
                            </div>

                            <section className="f7-card">
                                <div className="f7-section-heading">
                                    <div>
                                        <h3>Transaction Information</h3>
                                        <p>
                                            Recorded payment and gateway audit
                                            metadata.
                                        </p>
                                    </div>
                                </div>

                                <div className="f7-info-grid">
                                    <div className="f7-info-item">
                                        <span>Transaction ID</span>
                                        <strong>
                                            {payment.transactionId || "—"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Gateway Transaction ID</span>
                                        <strong>
                                            {payment.gatewayTransactionId || "—"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Currency</span>
                                        <strong>
                                            {payment.currency || "BDT"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Created At</span>
                                        <strong>
                                            {formatInvoiceDate(
                                                payment.createdAt
                                            )}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Verified At</span>
                                        <strong>
                                            {formatInvoiceDate(
                                                payment.verifiedAt
                                            )}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Paid At</span>
                                        <strong>
                                            {formatInvoiceDate(payment.paidAt)}
                                        </strong>
                                    </div>
                                </div>
                            </section>

                            {payment.status === "On Hold" && (
                                <HeldPaymentApproval
                                    payment={payment}
                                    onApproved={handleApprovalSuccess}
                                />
                            )}

                            {invoice && (
                                <section className="f7-card">
                                    <div className="f7-section-heading">
                                        <div>
                                            <h3>Associated Invoice</h3>
                                            <p>
                                                Current balance summary for the
                                                linked invoice.
                                            </p>
                                        </div>
                                        {invoice.status && (
                                            <span
                                                className={`f7-status ${String(
                                                    invoice.status
                                                )
                                                    .toLowerCase()
                                                    .replace(/\s+/g, "-")}`}
                                            >
                                                {invoice.status}
                                            </span>
                                        )}
                                    </div>

                                    <div className="f7-info-grid">
                                        <div className="f7-info-item">
                                            <span>Invoice Number</span>
                                            <strong>
                                                {invoice.invoiceNumber || "—"}
                                            </strong>
                                        </div>
                                        <div className="f7-info-item">
                                            <span>Invoice Total</span>
                                            <strong className="f7-money">
                                                {formatBDT(
                                                    invoice.totalAmountPaisa
                                                )}
                                            </strong>
                                        </div>
                                        <div className="f7-info-item">
                                            <span>Outstanding Balance</span>
                                            <strong className="f7-money">
                                                {formatBDT(
                                                    invoice.outstandingAmountPaisa
                                                )}
                                            </strong>
                                        </div>
                                    </div>
                                </section>
                            )}
                        </>
                    )}
                </div>

                <footer className="f7-modal-footer f7-modal-footer--split">
                    <button
                        type="button"
                        className="f7-btn-secondary"
                        onClick={onClose}
                    >
                        {nested ? "Back to Invoice" : "Close"}
                    </button>

                    {invoiceId && !nested && (
                        <button
                            type="button"
                            className="f7-btn-primary"
                            onClick={handleOpenInvoice}
                        >
                            View Invoice →
                        </button>
                    )}
                </footer>
            </section>
        </div>
    );
};

export default PaymentDetailsModal;