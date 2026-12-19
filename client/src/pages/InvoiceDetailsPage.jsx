import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
    getInvoiceById,
    formatBDT,
    formatInvoiceDate,
} from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/f7-rebuild.css";
import { getSession } from "../utils/authSession";
import CustomerPaymentSection from "../components/CustomerPaymentSection";
import PaymentHistorySection from "../components/PaymentHistorySection";
import ManualPaymentSection from "../components/ManualPaymentSection";

const InvoiceDetailsPage = () => {
    const { id } = useParams();

    const [invoice, setInvoice] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const role = getSession()?.user?.role;

    useEffect(() => {
        let active = true;

        const loadInvoice = async () => {
            try {
                setLoading(true);
                setError("");

                const data = await getInvoiceById(id);

                if (active) {
                    setInvoice(data.invoice);
                }
            } catch (err) {
                if (active) {
                    setError(
                        err.response?.data?.message ||
                        "Unable to retrieve this invoice."
                    );
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadInvoice();

        return () => {
            active = false;
        };
    }, [id]);

    if (loading) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-case-card repair-list-card">
                    <p>Loading invoice details...</p>
                </div>
            </section>
        );
    }

    if (error || !invoice) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <div className="repair-alert" role="alert">
                        <h3>Invoice unavailable</h3>
                        <p>
                            {error ||
                                "The requested invoice could not be found."}
                        </p>
                    </div>
                    <Link to="/invoices" className="repair-primary-btn">
                        Back to Invoices
                    </Link>
                </div>
            </section>
        );
    }

    const statusClass =
        invoice.status?.toLowerCase().replace(/\s+/g, "-") || "unknown";

    return (
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <div className="repair-page-header">
                <Link to="/invoices" className="repair-secondary-btn">
                    ← Back to Invoices
                </Link>
            </div>

            <header className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">INVOICE DETAILS</span>
                    <h1>{invoice.invoiceNumber}</h1>
                    <p>Issued on {formatInvoiceDate(invoice.issuedAt)}</p>
                </div>

                <div className="intake-form-actions">
                    <span className={`intake-status ${statusClass}`}>
                        {invoice.status}
                    </span>

                    {["Manager", "Admin"].includes(role) &&
                        !["Paid", "Void"].includes(invoice.status) && (
                            <Link
                                to={`/invoices/${invoice._id}/adjustments`}
                                className="repair-primary-btn"
                            >
                                Adjust Invoice
                            </Link>
                        )}
                </div>
            </header>

            <div className="intake-stats">
                <div className="intake-stat-card">
                    <span>Invoice Total</span>
                    <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                </div>
                <div className="intake-stat-card">
                    <span>Amount Paid</span>
                    <strong>{formatBDT(invoice.paidAmountPaisa)}</strong>
                </div>
                <div className="intake-stat-card">
                    <span>Outstanding Balance</span>
                    <strong>
                        {formatBDT(invoice.outstandingAmountPaisa)}
                    </strong>
                </div>
            </div>

            <div className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <h2>Invoice Information</h2>
                        <p>Basic information about this repair invoice.</p>
                    </div>
                </div>

                <div className="intake-form-grid">
                    <div>
                        <span>Invoice Number</span>
                        <strong>{invoice.invoiceNumber}</strong>
                    </div>
                    <div>
                        <span>Quotation Version</span>
                        <strong>Version {invoice.quotationVersion}</strong>
                    </div>
                    <div>
                        <span>Customer</span>
                        <strong>{invoice.customer?.fullName || "—"}</strong>
                    </div>
                    <div>
                        <span>Customer Email</span>
                        <strong>{invoice.customer?.email || "—"}</strong>
                    </div>
                    <div>
                        <span>Issued By</span>
                        <strong>{invoice.createdBy?.fullName || "—"}</strong>
                    </div>
                    <div>
                        <span>Due Date</span>
                        <strong>{formatInvoiceDate(invoice.dueDate)}</strong>
                    </div>
                </div>
            </div>

            <div className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <h2>Invoice Items</h2>
                        <p>Parts and labour included in this invoice.</p>
                    </div>
                </div>

                <div className="intake-table-wrapper repair-table-wrapper">
                    <table className="intake-case-table repair-table f7-data-table">
                        <thead>
                            <tr>
                                <th>Description</th>
                                <th>Type</th>
                                <th>Quantity</th>
                                <th>Unit Price</th>
                                <th>Line Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {invoice.items?.map((item, index) => (
                                <tr key={`${item.description}-${index}`}>
                                    <td data-label="Description">
                                        <strong>{item.description}</strong>
                                    </td>
                                    <td data-label="Type">{item.itemType}</td>
                                    <td data-label="Quantity">{item.quantity}</td>
                                    <td data-label="Unit Price">
                                        {formatBDT(item.unitPricePaisa)}
                                    </td>
                                    <td data-label="Line Total">
                                        {formatBDT(item.lineTotalPaisa)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="intake-form-actions">
                    <span>Subtotal</span>
                    <strong>{formatBDT(invoice.subtotalPaisa)}</strong>
                </div>
            </div>

            <div className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <h2>Adjustments</h2>
                        <p>Approved discounts and additional charges.</p>
                    </div>
                </div>

                {invoice.adjustments?.length > 0 ? (
                    <div className="intake-table-wrapper repair-table-wrapper">
                        <table className="intake-case-table repair-table f7-data-table">
                            <thead>
                                <tr>
                                    <th>Adjustment</th>
                                    <th>Reason</th>
                                    <th>Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {invoice.adjustments.map((adjustment, index) => (
                                    <tr key={index}>
                                        <td data-label="Adjustment">
                                            <strong>
                                                {adjustment.adjustmentType}
                                            </strong>
                                        </td>
                                        <td data-label="Reason">
                                            {adjustment.reason}
                                        </td>
                                        <td data-label="Amount">
                                            {adjustment.adjustmentType === "Discount"
                                                ? "−"
                                                : "+"}
                                            {formatBDT(adjustment.amountPaisa)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p>No adjustments have been applied to this invoice.</p>
                )}

                <div className="intake-form-actions">
                    <span>Final Invoice Total</span>
                    <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                </div>
            </div>

            <div className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <h2>Payment Summary</h2>
                        <p>Current payment status for this invoice.</p>
                    </div>
                </div>

                <div className="intake-form-grid">
                    <div>
                        <span>Outstanding Balance</span>
                        <strong>
                            {formatBDT(invoice.outstandingAmountPaisa)}
                        </strong>
                    </div>
                    <div>
                        <span>Invoice Status</span>
                        <strong>
                            <span className={`intake-status ${statusClass}`}>
                                {invoice.status}
                            </span>
                        </strong>
                    </div>
                </div>

                {invoice.status === "Paid" ? (
                    <p>This invoice has been fully paid.</p>
                ) : invoice.status === "Void" ? (
                    <p>This invoice has been voided.</p>
                ) : null}
            </div>

            <CustomerPaymentSection invoice={invoice} />
            <ManualPaymentSection invoice={invoice} />
            <PaymentHistorySection invoiceId={invoice._id} />
        </section>
    );
};

export default InvoiceDetailsPage;