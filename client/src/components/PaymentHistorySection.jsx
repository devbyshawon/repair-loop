import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getPayments } from "../services/paymentService";
import { formatBDT, formatInvoiceDate } from "../services/invoicingService";

import "../styles/payment.css";
import "../styles/f7-rebuild.css";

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
        <div className="intake-assessment-card">
            <div className="intake-section-heading">
                <div>
                    <h2>Payment History</h2>
                    <p>Transactions associated with this invoice.</p>
                </div>
            </div>

            {loading ? (
                <p>Loading payment history...</p>
            ) : error ? (
                <p role="alert">{error}</p>
            ) : payments.length === 0 ? (
                <p>
                    No payment transactions have been recorded for this invoice.
                </p>
            ) : (
                <div className="intake-table-wrapper repair-table-wrapper">
                    <table className="intake-case-table repair-table f7-data-table">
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
                                    <td data-label="Transaction ID">
                                        <strong>
                                            {payment.transactionId || "—"}
                                        </strong>
                                    </td>
                                    <td data-label="Type">{payment.paymentType || "—"}</td>
                                    <td data-label="Method">{payment.paymentMethod || "—"}</td>
                                    <td data-label="Amount">
                                        {formatBDT(payment.amountPaisa)}
                                    </td>
                                    <td data-label="Date">
                                        {formatInvoiceDate(
                                            payment.paidAt || payment.createdAt
                                        )}
                                    </td>
                                    <td data-label="Status">
                                        <span
                                            className={`intake-status  ${String(
                                                payment.status || ""
                                            ).toLowerCase().replace(/\s+/g, "-")}`}
                                        >
                                            {payment.status}
                                        </span>
                                    </td>
                                    <td data-label="Details">
                                        <Link to={`/payments/${payment._id}`}>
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