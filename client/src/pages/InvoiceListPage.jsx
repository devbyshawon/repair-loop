import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSession } from "../utils/authSession";

import { getInvoices, formatBDT, formatInvoiceDate, } from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/f7-rebuild.css";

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
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <div className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">FINANCIAL MANAGEMENT</span>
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
                    <Link to="/invoices/new" className="repair-primary-btn">
                        + Generate Invoice
                    </Link>
                )}
            </div>

            <div className="intake-stats">
                <div className="intake-stat-card">
                    <span>Total Invoices</span>
                    <strong>{invoices.length}</strong>
                    <small>Invoices available</small>
                </div>

                <div className="intake-stat-card">
                    <span>Total Paid</span>
                    <strong>{formatBDT(totalPaid)}</strong>
                    <small>Payments recorded</small>
                </div>

                <div className="intake-stat-card">
                    <span>Outstanding</span>
                    <strong>{formatBDT(totalOutstanding)}</strong>
                    <small>Remaining balance</small>
                </div>
            </div>

            <div className="intake-section-heading repair-list-heading">
                <div>
                    <h2>All Invoices</h2>
                    <p>Review invoice details and payment progress.</p>
                </div>
                <span>{invoices.length} records</span>
            </div>

            {loading && (
                <div className="intake-case-card repair-list-card">
                    <div />
                    <p>Loading invoices...</p>
                </div>
            )}

            {!loading && error && (
                <div className="repair-alert">
                    <h3>Unable to load invoices</h3>
                    <p>{error}</p>
                    <button onClick={() => window.location.reload()}>
                        Try Again
                    </button>
                </div>
            )}

            {!loading && !error && invoices.length === 0 && (
                <div className="intake-case-card repair-list-card">
                    <div>৳</div>
                    <h3>No invoices yet</h3>
                    <p>
                        {role === "Customer"
                            ? "Your repair invoices will appear here once they are issued."
                            : "No invoices have been generated yet."}
                    </p>
                </div>
            )}

            {!loading && !error && invoices.length > 0 && (
                <div className="intake-table-wrapper repair-table-wrapper">
                    <table className="intake-case-table repair-table f7-data-table">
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
                                    <td data-label="Invoice">
                                        <strong>{invoice.invoiceNumber}</strong>
                                        <small>
                                            Quotation v{invoice.quotationVersion}
                                        </small>
                                    </td>

                                    {role !== "Customer" && (
                                        <td data-label="Customer">
                                            <strong>
                                                {invoice.customer?.fullName || "Customer"}
                                            </strong>
                                            <small>
                                                {invoice.customer?.email || "—"}
                                            </small>
                                        </td>
                                    )}

                                    <td data-label="Issued Date">{formatInvoiceDate(invoice.issuedAt)}</td>

                                    <td data-label="Total Amount">
                                        {formatBDT(invoice.totalAmountPaisa)}
                                    </td>

                                    <td data-label="Outstanding">
                                        {formatBDT(invoice.outstandingAmountPaisa)}
                                    </td>

                                    <td data-label="Status">
                                        <span className={`intake-status  ${getStatusClass(invoice.status)}`}>
                                            {invoice.status}
                                        </span>
                                    </td>

                                    <td data-label="Action">
                                        <Link to={`/invoices/${invoice._id}`}>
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