import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSession } from "../utils/authSession";

import { getInvoices, formatBDT, formatInvoiceDate, } from "../services/invoicingService";

import "../styles/invoicing.css";

const InvoiceListPage = () => {
    const session = getSession();
    const role = session?.user?.role;

    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        const loadInvoices = async () => {
            try {
                setLoading(true);
                setError("");

                const data = await getInvoices();

                if (active) {
                    setInvoices(data.invoices || []);
                }
            } catch (err) {
                if (active) {
                    setError(
                        err.response?.data?.message ||
                        "Unable to load invoices. Please try again."
                    );
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadInvoices();

        return () => {
            active = false;
        };
    }, []);

    const totalOutstanding = invoices.reduce(
        (sum, invoice) => sum + (invoice.outstandingAmountPaisa || 0),
        0
    );

    const totalPaid = invoices.reduce(
        (sum, invoice) => sum + (invoice.paidAmountPaisa || 0),
        0
    );

    const getStatusClass = (status) => {
        return status?.toLowerCase().replace(/\s+/g, "-") || "unknown";
    };

    return (
        <section className="f7-page">
            <div className="f7-page-header">
                <div>
                    <span className="f7-eyebrow">FINANCIAL MANAGEMENT</span>
                    <h1>
                        {role === "Customer"
                            ? "My Repair Invoices"
                            : "Invoice Management"}
                    </h1>
                    <p>
                        {role === "Customer"
                            ? "View your repair invoices, payment status and outstanding balances."
                            : "Manage customer invoices and monitor outstanding balances."}
                    </p>
                </div>

                {["Manager", "Admin"].includes(role) && (
                    <Link to="/invoices/new" className="f7-primary-button">
                        + Generate Invoice
                    </Link>
                )}
            </div>

            <div className="f7-summary-grid">
                <div className="f7-summary-card">
                    <span>Total Invoices</span>
                    <strong>{invoices.length}</strong>
                    <small>Invoices available</small>
                </div>

                <div className="f7-summary-card">
                    <span>Total Paid</span>
                    <strong>{formatBDT(totalPaid)}</strong>
                    <small>Payments recorded</small>
                </div>

                <div className="f7-summary-card">
                    <span>Outstanding</span>
                    <strong>{formatBDT(totalOutstanding)}</strong>
                    <small>Remaining balance</small>
                </div>
            </div>

            <div className="f7-section-heading">
                <div>
                    <h2>All Invoices</h2>
                    <p>Review invoice details and payment progress.</p>
                </div>
                <span className="f7-count">{invoices.length} records</span>
            </div>

            {loading && (
                <div className="f7-state-card">
                    <div className="f7-loader" />
                    <p>Loading invoices...</p>
                </div>
            )}

            {!loading && error && (
                <div className="f7-state-card f7-error">
                    <h3>Unable to load invoices</h3>
                    <p>{error}</p>
                    <button onClick={() => window.location.reload()}>
                        Try Again
                    </button>
                </div>
            )}

            {!loading && !error && invoices.length === 0 && (
                <div className="f7-state-card">
                    <div className="f7-empty-icon">৳</div>
                    <h3>No invoices yet</h3>
                    <p>
                        {role === "Customer"
                            ? "Your repair invoices will appear here once they are issued."
                            : "No invoices have been generated yet."}
                    </p>
                </div>
            )}

            {!loading && !error && invoices.length > 0 && (
                <div className="f7-table-wrapper">
                    <table className="f7-invoice-table">
                        <thead>
                            <tr>
                                <th>Invoice</th>
                                {role !== "Customer" && <th>Customer</th>}
                                <th>Issued Date</th>
                                <th>Total Amount</th>
                                <th>Outstanding</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {invoices.map((invoice) => (
                                <tr key={invoice._id}>
                                    <td>
                                        <strong>{invoice.invoiceNumber}</strong>
                                        <small>
                                            Quotation v{invoice.quotationVersion}
                                        </small>
                                    </td>

                                    {role !== "Customer" && (
                                        <td>
                                            <strong>
                                                {invoice.customer?.fullName || "Customer"}
                                            </strong>
                                            <small>
                                                {invoice.customer?.email || "—"}
                                            </small>
                                        </td>
                                    )}

                                    <td>{formatInvoiceDate(invoice.issuedAt)}</td>

                                    <td className="f7-money">
                                        {formatBDT(invoice.totalAmountPaisa)}
                                    </td>

                                    <td className="f7-money">
                                        {formatBDT(invoice.outstandingAmountPaisa)}
                                    </td>

                                    <td>
                                        <span className={`f7-status ${getStatusClass(invoice.status)}`}>
                                            {invoice.status}
                                        </span>
                                    </td>

                                    <td>
                                        <Link
                                            className="f7-view-link"
                                            to={`/invoices/${invoice._id}`}
                                        >
                                            View Details →
                                        </Link>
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

export default InvoiceListPage;