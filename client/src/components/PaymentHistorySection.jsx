import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getPayments } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/payment.css";

const PaymentHistorySection = ({ invoiceId }) => {
    const [payments, setPayments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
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
    }, [invoiceId]);

    return (
        <div className="f7-content-card">
            <div className="f7-card-heading">
                <div>
                    <h2>Payment History</h2>
                    <p>Transactions associated with this invoice.</p>
                </div>
            </div>

            {loading ? (
                <p className="f7-muted-text">Loading payment history...</p>
            ) : error ? (
                <p className="f7-payment-error" role="alert">{error}</p>
            ) : payments.length === 0 ? (
                <p className="f7-muted-text">
                    No payment transactions have been recorded for this invoice.
                </p>
            ) : (
                <div className="f7-table-wrapper">
                    <table className="f7-invoice-table">
                        <thead>
                            <tr>
                                <th>Transaction ID</th>
                                <th>Type</th>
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
            )}
        </div>
    );
};

export default PaymentHistorySection;