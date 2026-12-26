import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getPayments } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";
import "../styles/payment.css";

const PaymentHistorySection = ({
    invoiceId,
    refreshKey = 0,
    onSelectPayment,
}) => {
    const [payments, setPayments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!invoiceId) return undefined;

        let active = true;

        const loadPayments = async () => {
            try {
                setLoading(true);
                setError("");

                const result = await getPayments(invoiceId, 1, 20);

                if (active) {
                    setPayments(result.payments || []);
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
    }, [invoiceId, refreshKey]);

    const getStatusClass = (status) =>
        String(status || "unknown")
            .toLowerCase()
            .replace(/\s+/g, "-");

    return (
        <section className="f7-card">
            <div className="f7-section-heading">
                <div>
                    <span className="f7-eyebrow">Transactions</span>
                    <h3>Payment History</h3>
                    <p>Payments recorded against this invoice.</p>
                </div>

                {!loading && !error && (
                    <span className="f7-count-pill">
                        {payments.length}{" "}
                        {payments.length === 1 ? "transaction" : "transactions"}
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
                    <h3>Unable to load payment history</h3>
                    <p>{error}</p>
                </div>
            ) : payments.length === 0 ? (
                <div className="f7-state">
                    <div className="f7-state-icon" aria-hidden="true">৳</div>
                    <h3>No payment transactions yet</h3>
                    <p>
                        Payments recorded for this invoice will appear here
                        automatically.
                    </p>
                </div>
            ) : (
                <div className="f7-table-wrap">
                    <table className="f7-table">
                        <thead>
                            <tr>
                                <th>Transaction ID</th>
                                <th>Type</th>
                                <th>Method</th>
                                <th>Amount</th>
                                <th>Date</th>
                                <th>Status</th>
                                <th className="f7-align-right">Details</th>
                            </tr>
                        </thead>
                        <tbody>
                            {payments.map((payment) => (
                                <tr key={payment._id}>
                                    <td data-label="Transaction ID">
                                        <div className="f7-cell-primary">
                                            <strong>
                                                {payment.transactionId || "—"}
                                            </strong>
                                        </div>
                                    </td>
                                    <td data-label="Type">
                                        {payment.paymentType || "—"}
                                    </td>
                                    <td data-label="Method">
                                        {payment.paymentMethod || "—"}
                                    </td>
                                    <td data-label="Amount">
                                        <strong className="f7-money">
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
                                        {onSelectPayment ? (
                                            <button
                                                type="button"
                                                className="f7-table-btn"
                                                onClick={() =>
                                                    onSelectPayment(payment._id)
                                                }
                                            >
                                                View Details
                                            </button>
                                        ) : (
                                            <Link
                                                to={`/payments/${payment._id}`}
                                                className="f7-table-btn"
                                            >
                                                View Details
                                            </Link>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
};

export default PaymentHistorySection;