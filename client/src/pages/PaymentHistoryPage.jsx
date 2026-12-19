import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getPayments } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/payment.css";
import "../styles/f7-rebuild.css";

const PaymentHistoryPage = () => {
    const [payments, setPayments] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        const loadPayments = async () => {
            try {
                setLoading(true);
                setError("");

                const result = await getPayments(null, page, 10);

                if (active) {
                    setPayments(result.payments || []);
                    setPagination(result.pagination || null);
                }
            } catch (err) {
                if (active) {
                    setError(
                        err.response?.data?.message ||
                        "Unable to load payment history."
                    );
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadPayments();

        return () => {
            active = false;
        };
    }, [page]);

    return (
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <header className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">PAYMENTS</span>
                    <h1>Payment History</h1>
                    <p>Review your recorded payment transactions.</p>
                </div>
            </header>

            <div className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <h2>Transactions</h2>
                        <p>
                            Payment records associated with your invoices.
                        </p>
                    </div>
                    {!loading && !error && (
                        <span>{payments.length} records on this page</span>
                    )}
                </div>

                {loading ? (
                    <div className="intake-case-card repair-list-card">
                        <p>Loading payment history...</p>
                    </div>
                ) : error ? (
                    <div className="repair-alert" role="alert">
                        <h3>Unable to load payments</h3>
                        <p>{error}</p>
                    </div>
                ) : payments.length === 0 ? (
                    <div className="intake-case-card repair-list-card">
                        <h3>No payments yet</h3>
                        <p>Your recorded transactions will appear here.</p>
                        <Link to="/invoices" className="repair-primary-btn">
                            View Invoices
                        </Link>
                    </div>
                ) : (
                    <>
                        <div className="intake-table-wrapper repair-table-wrapper">
                            <table className="intake-case-table repair-table f7-data-table">
                                <thead>
                                    <tr>
                                        <th>Transaction ID</th>
                                        <th>Invoice</th>
                                        <th>Payment Type</th>
                                        <th>Method</th>
                                        <th>Amount</th>
                                        <th>Date</th>
                                        <th>Status</th>
                                        <th>Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {payments.map((payment) => (
                                        <tr key={payment._id}>
                                            <td data-label="Transaction ID">
                                                <strong>
                                                    {payment.transactionId || "—"}
                                                </strong>
                                            </td>
                                            <td data-label="Invoice">
                                                {payment.invoice?.invoiceNumber || "—"}
                                            </td>
                                            <td data-label="Payment Type">
                                                {payment.paymentType || "—"}
                                            </td>
                                            <td data-label="Method">
                                                {payment.paymentMethod || "—"}
                                            </td>
                                            <td data-label="Amount">
                                                <strong>
                                                    {formatBDT(payment.amountPaisa)}
                                                </strong>
                                            </td>
                                            <td data-label="Date">
                                                {formatInvoiceDate(
                                                    payment.paidAt || payment.createdAt
                                                )}
                                            </td>
                                            <td data-label="Status">
                                                <span
                                                    className={`intake-status ${String(
                                                        payment.status || ""
                                                    ).toLowerCase().replace(/\s+/g, "-")}`}
                                                >
                                                    {payment.status}
                                                </span>
                                            </td>
                                            <td data-label="Details">
                                                <Link
                                                    to={`/payments/${payment._id}`}
                                                    className="repair-primary-btn"
                                                >
                                                    View Details
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {pagination && pagination.totalPages > 1 && (
                            <div className="intake-form-actions">
                                <button
                                    type="button"
                                    className="repair-secondary-btn"
                                    disabled={page <= 1 || loading}
                                    onClick={() =>
                                        setPage((current) => current - 1)
                                    }
                                >
                                    Previous
                                </button>

                                <span>
                                    Page {pagination.page} of{" "}
                                    {pagination.totalPages}
                                </span>

                                <button
                                    type="button"
                                    className="repair-secondary-btn"
                                    disabled={
                                        page >= pagination.totalPages || loading
                                    }
                                    onClick={() =>
                                        setPage((current) => current + 1)
                                    }
                                >
                                    Next
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
};

export default PaymentHistoryPage;