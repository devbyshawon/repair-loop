import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getInvoiceById, formatBDT, formatInvoiceDate, } from "../services/invoicingService";

import "../styles/invoicing.css";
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
            <section className="f7-page">
                <div className="f7-state-card">
                    <div className="f7-loader" />
                    <p>Loading invoice details...</p>
                </div>
            </section>
        );
    }

    if (error || !invoice) {
        return (
            <section className="f7-page">
                <div className="f7-state-card f7-error">
                    <h3>Invoice unavailable</h3>
                    <p>{error || "The requested invoice could not be found."}</p>
                    <Link to="/invoices" className="f7-primary-button">
                        Back to Invoices
                    </Link>
                </div>
            </section>
        );
    }

    const statusClass =
        invoice.status?.toLowerCase().replace(/\s+/g, "-") || "unknown";

    return (
        <section className="f7-page">
            <div className="f7-details-topbar">
                <Link to="/invoices" className="f7-back-link">
                    ← Back to Invoices
                </Link>
            </div>

            <div className="f7-page-header f7-details-header">
                <div>
                    <span className="f7-eyebrow">INVOICE DETAILS</span>
                    <h1>{invoice.invoiceNumber}</h1>
                    <p>
                        Issued on {formatInvoiceDate(invoice.issuedAt)}
                    </p>
                </div>

                <div className="f7-header-actions">
                    <span className={`f7-status f7-large-status ${statusClass}`}>
                        {invoice.status}
                    </span>

                    {["Manager", "Admin"].includes(role) &&
                        !["Paid", "Void"].includes(invoice.status) && (
                            <Link
                                to={`/invoices/${invoice._id}/adjustments`}
                                className="f7-primary-button"
                            >
                                Adjust Invoice
                            </Link>
                        )}
                </div>
            </div>

            <div className="f7-details-grid">
                <div className="f7-detail-card">
                    <span>Invoice Total</span>
                    <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                </div>

                <div className="f7-detail-card">
                    <span>Amount Paid</span>
                    <strong>{formatBDT(invoice.paidAmountPaisa)}</strong>
                </div>

                <div className="f7-detail-card">
                    <span>Outstanding Balance</span>
                    <strong className="f7-outstanding">
                        {formatBDT(invoice.outstandingAmountPaisa)}
                    </strong>
                </div>
            </div>

            <div className="f7-content-card">
                <div className="f7-card-heading">
                    <div>
                        <h2>Invoice Information</h2>
                        <p>Basic information about this repair invoice.</p>
                    </div>
                </div>

                <div className="f7-information-grid">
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

            <div className="f7-content-card">
                <div className="f7-card-heading">
                    <div>
                        <h2>Invoice Items</h2>
                        <p>Parts and labour included in this invoice.</p>
                    </div>
                </div>

                <div className="f7-table-wrapper">
                    <table className="f7-invoice-table">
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
                                    <td><strong>{item.description}</strong></td>
                                    <td>{item.itemType}</td>
                                    <td>{item.quantity}</td>
                                    <td>{formatBDT(item.unitPricePaisa)}</td>
                                    <td className="f7-money">
                                        {formatBDT(item.lineTotalPaisa)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="f7-total-row">
                    <span>Subtotal</span>
                    <strong>{formatBDT(invoice.subtotalPaisa)}</strong>
                </div>
            </div>

            <div className="f7-content-card">
                <div className="f7-card-heading">
                    <div>
                        <h2>Adjustments</h2>
                        <p>Approved discounts and additional charges.</p>
                    </div>
                </div>

                {invoice.adjustments?.length > 0 ? (
                    <div className="f7-adjustments-list">
                        {invoice.adjustments.map((adjustment, index) => (
                            <div className="f7-adjustment-row" key={index}>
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
                    <p className="f7-muted-text">
                        No adjustments have been applied to this invoice.
                    </p>
                )}

                <div className="f7-total-row f7-grand-total">
                    <span>Final Invoice Total</span>
                    <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                </div>
            </div>

            <div className="f7-details-footer">
                <div>
                    <span>Outstanding Balance</span>
                    <strong>{formatBDT(invoice.outstandingAmountPaisa)}</strong>
                </div>

                {invoice.status === "Paid" ? (
                    <span className="f7-paid-message">
                        <span>✓</span> This invoice has been fully paid.
                    </span>
                ) : invoice.status === "Void" ? (
                    <span className="f7-muted-text">
                        This invoice has been voided.
                    </span>
                ) : (
                    <span className="f7-muted-text">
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