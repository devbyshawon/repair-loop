import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getPayments } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";
import PaymentDetailsModal from "../components/PaymentDetailsModal";
import "../styles/f7-rebuild.css";
import "../styles/payment.css";

const getStatusClass = (status) =>
    String(status || "unknown")
        .toLowerCase()
        .replace(/\s+/g, "-");

export default function PaymentHistoryPage({ initialPaymentId = null }) {
    const navigate = useNavigate();

    const [payments, setPayments] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [toast, setToast] = useState("");
    const [selectedPaymentId, setSelectedPaymentId] = useState(
        initialPaymentId || null
    );

    const [prevInitialPaymentId, setPrevInitialPaymentId] = useState(initialPaymentId);
    if (initialPaymentId !== prevInitialPaymentId) {
        setPrevInitialPaymentId(initialPaymentId);
        setSelectedPaymentId(initialPaymentId || null);
    }

    const loadPayments = useCallback(async (targetPage = page) => {
        try {
            setLoading(true);
            setError("");

            const result = await getPayments(null, targetPage, 10);
            setPayments(result.payments || []);
            setPagination(result.pagination || null);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    "Unable to load payment history."
            );
        } finally {
            setLoading(false);
        }
    }, [page]);

    useEffect(() => {
        loadPayments(page);
    }, [page, loadPayments]);

    // Body scroll lock while modal is open
    useEffect(() => {
        if (!selectedPaymentId) return undefined;

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, [selectedPaymentId]);

    const closePaymentModal = useCallback(() => {
        setSelectedPaymentId(null);
        if (initialPaymentId) {
            navigate("/payments", { replace: true });
        }
    }, [initialPaymentId, navigate]);

    const handlePaymentApproved = async (message) => {
        setToast(message || "Held payment approved and reconciled.");
        await loadPayments(page);
    };

    const pageSummary = useMemo(() => {
        const succeeded = payments.filter((p) => p.status === "Success").length;
        const onHold = payments.filter((p) => p.status === "On Hold").length;
        return { succeeded, onHold };
    }, [payments]);

    return (
        <section className="f7-page">
            <header className="f7-header">
                <div>
                    <span className="f7-eyebrow">Payments</span>
                    <h1>Payment History</h1>
                    <p>
                        Review recorded transactions, gateway verifications, and
                        held approvals.
                    </p>
                </div>

                <div className="f7-header-actions">
                    <button
                        type="button"
                        className="f7-btn-secondary"
                        onClick={() => loadPayments(page)}
                        disabled={loading}
                    >
                        Refresh
                    </button>
                    <Link to="/invoices" className="f7-btn-secondary">
                        View Invoices
                    </Link>
                </div>
            </header>

            {toast && (
                <div className="f7-banner-success" role="status">
                    <span>{toast}</span>
                    <button
                        type="button"
                        className="f7-banner-close"
                        onClick={() => setToast("")}
                        aria-label="Dismiss notification"
                    >
                        ×
                    </button>
                </div>
            )}

            <div className="f7-stats">
                <article className="f7-stat-card">
                    <span>Total Transactions</span>
                    <strong>{pagination?.total ?? payments.length}</strong>
                    <small>Across all pages</small>
                </article>
                <article className="f7-stat-card f7-stat-card--success">
                    <span>Succeeded (This Page)</span>
                    <strong>{pageSummary.succeeded}</strong>
                    <small>Verified &amp; reconciled</small>
                </article>
                <article className="f7-stat-card f7-stat-card--accent">
                    <span>On Hold (This Page)</span>
                    <strong>{pageSummary.onHold}</strong>
                    <small>Awaiting review</small>
                </article>
            </div>

            <section className="f7-card">
                <div className="f7-section-heading">
                    <div>
                        <h2>Transactions</h2>
                        <p>
                            Select any transaction to open its full audit
                            details.
                        </p>
                    </div>
                    {!loading && !error && (
                        <span className="f7-count-pill">
                            {payments.length} on this page
                        </span>
                    )}
                </div>

                {loading ? (
                    <div className="f7-state">
                        <div className="f7-spinner" aria-hidden="true" />
                        <p>Loading payment history...</p>
                    </div>
                ) : error ? (
                    <div className="f7-alert" role="alert">
                        <h3>Unable to load payments</h3>
                        <p>{error}</p>
                        <div className="f7-alert-actions">
                            <button
                                type="button"
                                className="f7-btn-secondary"
                                onClick={() => loadPayments(page)}
                            >
                                Try Again
                            </button>
                        </div>
                    </div>
                ) : payments.length === 0 ? (
                    <div className="f7-state">
                        <div className="f7-state-icon" aria-hidden="true">৳</div>
                        <h3>No payments yet</h3>
                        <p>Your recorded transactions will appear here.</p>
                        <Link to="/invoices" className="f7-btn-primary">
                            View Invoices
                        </Link>
                    </div>
                ) : (
                    <>
                        <div className="f7-table-wrap">
                            <table className="f7-table">
                                <thead>
                                    <tr>
                                        <th>Transaction ID</th>
                                        <th>Invoice</th>
                                        <th>Type</th>
                                        <th>Method</th>
                                        <th className="f7-align-right">
                                            Amount
                                        </th>
                                        <th>Date</th>
                                        <th>Status</th>
                                        <th className="f7-align-right">
                                            Details
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {payments.map((payment) => (
                                        <tr key={payment._id}>
                                            <td data-label="Transaction ID">
                                                <div className="f7-cell-primary">
                                                    <strong>
                                                        {payment.transactionId ||
                                                            "—"}
                                                    </strong>
                                                </div>
                                            </td>
                                            <td data-label="Invoice">
                                                {payment.invoice
                                                    ?.invoiceNumber || "—"}
                                            </td>
                                            <td data-label="Type">
                                                {payment.paymentType || "—"}
                                            </td>
                                            <td data-label="Method">
                                                {payment.paymentMethod || "—"}
                                            </td>
                                            <td
                                                data-label="Amount"
                                                className="f7-align-right f7-money"
                                            >
                                                <strong>
                                                    {formatBDT(
                                                        payment.amountPaisa
                                                    )}
                                                </strong>
                                            </td>
                                            <td data-label="Date">
                                                {formatInvoiceDate(
                                                    payment.paidAt ||
                                                        payment.createdAt
                                                )}
                                            </td>
                                            <td data-label="Status">
                                                <span
                                                    className={`f7-status ${getStatusClass(
                                                        payment.status
                                                    )}`}
                                                >
                                                    {payment.status || "Unknown"}
                                                </span>
                                            </td>
                                            <td
                                                data-label="Details"
                                                className="f7-align-right"
                                            >
                                                <button
                                                    type="button"
                                                    className="f7-table-btn"
                                                    onClick={() =>
                                                        setSelectedPaymentId(
                                                            payment._id
                                                        )
                                                    }
                                                >
                                                    View Details →
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {pagination && pagination.totalPages > 1 && (
                            <div className="f7-pagination">
                                <span className="f7-pagination-info">
                                    Page {pagination.page} of{" "}
                                    {pagination.totalPages} ({pagination.total}{" "}
                                    total)
                                </span>

                                <div className="f7-pagination-controls">
                                    <button
                                        type="button"
                                        className="f7-btn-secondary"
                                        disabled={page <= 1 || loading}
                                        onClick={() =>
                                            setPage((current) => current - 1)
                                        }
                                    >
                                        Previous
                                    </button>
                                    <button
                                        type="button"
                                        className="f7-btn-secondary"
                                        disabled={
                                            page >= pagination.totalPages ||
                                            loading
                                        }
                                        onClick={() =>
                                            setPage((current) => current + 1)
                                        }
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </section>

            {selectedPaymentId && (
                <PaymentDetailsModal
                    paymentId={selectedPaymentId}
                    onClose={closePaymentModal}
                    onApproved={handlePaymentApproved}
                    onViewInvoice={(invoiceId) => {
                        setSelectedPaymentId(null);
                        navigate(`/invoices/${invoiceId}`);
                    }}
                />
            )}
        </section>
    );
}