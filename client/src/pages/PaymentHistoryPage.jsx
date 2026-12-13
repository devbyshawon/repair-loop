import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getPayments } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/payment.css";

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
        <section className="f7-page">
            <div className="f7-page-header">
                <div>
                    <span className="f7-eyebrow">PAYMENTS</span>
                    <h1>Payment History</h1>
                    <p>Review your recorded payment transactions.</p>
                </div>
            </div>

            <div className="f7-content-card">
                {loading ? (
                    <div className="f7-state-card">
                        <div className="f7-loader" />
                        <p>Loading payment history...</p>
                    </div>
                ) : error ? (
                    <div className="f7-state-card f7-error">
                        <p>{error}</p>
                    </div>
                ) : payments.length === 0 ? (
                    <div className="f7-state-card">
                        <h3>No payments yet</h3>
                        <p>Your recorded transactions will appear here.</p>
                        <Link to="/invoices" className="f7-primary-button">
                            View Invoices
                        </Link>
                    </div>
                ) : (
                    <>
                        <div className="f7-table-wrapper">
                            <table className="f7-invoice-table">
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
                                            <td>
                                                <strong>
                                                    {payment.transactionId || "—"}
                                                </strong>
                                            </td>
                                            <td>
                                                {payment.invoice?.invoiceNumber || "—"}
                                            </td>
                                            <td>{payment.paymentType || "—"}</td>
                                            <td>{payment.paymentMethod || "—"}</td>
                                            <td className="f7-money">
                                                {formatBDT(payment.amountPaisa)}
                                            </td>
                                            <td>
                                                {formatInvoiceDate(
                                                    payment.paidAt || payment.createdAt
                                                )}
                                            </td>
                                            <td>
                                                <span
                                                    className={`f7-status ${String(
                                                        payment.status || ""
                                                    ).toLowerCase().replace(/\s+/g, "-")}`}
                                                >
                                                    {payment.status}
                                                </span>
                                            </td>
                                            <td>
                                                <Link
                                                    to={`/payments/${payment._id}`}
                                                    className="f7-payment-details-link"
                                                >
                                                    View
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {pagination && pagination.totalPages > 1 && (
                            <div className="f7-pagination">
                                <button
                                    type="button"
                                    className="f7-secondary-button"
                                    disabled={page <= 1 || loading}
                                    onClick={() => setPage((current) => current - 1)}
                                >
                                    Previous
                                </button>

                                <span>
                                    Page {pagination.page} of {pagination.totalPages}
                                </span>

                                <button
                                    type="button"
                                    className="f7-secondary-button"
                                    disabled={
                                        page >= pagination.totalPages || loading
                                    }
                                    onClick={() => setPage((current) => current + 1)}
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