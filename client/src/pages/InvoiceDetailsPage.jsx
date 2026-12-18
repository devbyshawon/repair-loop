import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getInvoiceById, formatBDT, formatInvoiceDate, } from "../services/invoicingService";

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
                    <div />
                    <p>Loading invoice details...</p>
                </div>
            </section>
        );
    }

    if (error || !invoice) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="repair-alert">
                    <h3>Invoice unavailable</h3>
                    <p>{error || "The requested invoice could not be found."}</p>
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
            <div>
                <Link to="/invoices">
                    ← Back to Invoices
                </Link>
            </div>

            <div className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">INVOICE DETAILS</span>
                    <h1>{invoice.invoiceNumber}</h1>
                    <p>
                        Issued on {formatInvoiceDate(invoice.issuedAt)}
                    </p>
                </div>

                <div>
                    <span className={`intake-status   ${statusClass}`}>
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
            </div>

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
                                    <td data-label="Description"><strong>{item.description}</strong></td>
                                    <td data-label="Type">{item.itemType}</td>
                                    <td data-label="Quantity">{item.quantity}</td>
                                    <td data-label="Unit Price">{formatBDT(item.unitPricePaisa)}</td>
                                    <td data-label="Line Total">
                                        {formatBDT(item.lineTotalPaisa)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div>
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
                    <div>
                        {invoice.adjustments.map((adjustment, index) => (
                            <div key={index}>
                                <div>
                                    <strong>{adjustment.adjustmentType}</strong>
                                    <p>{adjustment.reason}</p>
                                </div>

                                <strong>
                                    {adjustment.adjustmentType === "Discount"
                                        ? "−"
                                        : "+"}
                                    {formatBDT(adjustment.amountPaisa)}
                                </strong>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p>
                        No adjustments have been applied to this invoice.
                    </p>
                )}

                <div>
                    <span>Final Invoice Total</span>
                    <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                </div>
            </div>

            <div>
                <div>
                    <span>Outstanding Balance</span>
                    <strong>{formatBDT(invoice.outstandingAmountPaisa)}</strong>
                </div>

                {invoice.status === "Paid" ? (
                    <span>
                        <span>✓</span> This invoice has been fully paid.
                    </span>
                ) : invoice.status === "Void" ? (
                    <span>
                        This invoice has been voided.
                    </span>
                ) : (
                    <span>
                    </span>
                )}
            </div>
            <CustomerPaymentSection invoice={invoice} />
            <ManualPaymentSection invoice={invoice} />
            <PaymentHistorySection invoiceId={invoice._id} />
        </section>
    );
};

export default InvoiceDetailsPage;