import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getSession } from "../utils/authSession";
import {
    addInvoiceAdjustment,
    createInvoice,
    formatBDT,
    formatInvoiceDate,
    getInvoiceById,
    getInvoices,
    parseBdtToPaisa,
} from "../services/invoicingService";
import CustomerPaymentSection from "../components/CustomerPaymentSection";
import ManualPaymentSection from "../components/ManualPaymentSection";
import PaymentHistorySection from "../components/PaymentHistorySection";
import PaymentDetailsModal from "../components/PaymentDetailsModal";
import "../styles/f7-rebuild.css";
import "../styles/payment.css";

const STATUS_FILTERS = ["All", "Issued", "Partially Paid", "Paid", "Void"];

const getStatusClass = (status) =>
    String(status || "unknown")
        .toLowerCase()
        .replace(/\s+/g, "-");

/* ---------- Modal: Generate Invoice ---------- */
const CreateInvoiceModal = ({ onClose, onCreated, onOpenExisting }) => {
    const [repairCaseId, setRepairCaseId] = useState("");
    const [quotationVersion, setQuotationVersion] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [existingInvoiceId, setExistingInvoiceId] = useState(null);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setExistingInvoiceId(null);

        const trimmedId = repairCaseId.trim();

        if (!trimmedId) {
            setError("Please enter a repair case ID.");
            return;
        }

        if (!/^[a-fA-F0-9]{24}$/.test(trimmedId)) {
            setError(
                "Invalid Repair Case ID. Enter the 24-character MongoDB ID, not the invoice number."
            );
            return;
        }

        if (
            quotationVersion !== "" &&
            (!Number.isInteger(Number(quotationVersion)) ||
                Number(quotationVersion) < 1)
        ) {
            setError("Quotation version must be a positive whole number.");
            return;
        }

        try {
            setSubmitting(true);

            const result = await createInvoice(trimmedId, quotationVersion);
            onCreated(
                result.invoice,
                result.message || "Invoice generated successfully."
            );
        } catch (err) {
            const conflictInvoiceId = err.response?.data?.invoice?._id || null;
            setExistingInvoiceId(conflictInvoiceId);
            setError(
                err.response?.data?.message ||
                    "Unable to generate the invoice."
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="f7-modal-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !submitting) {
                    onClose();
                }
            }}
        >
            <section
                className="f7-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f7-create-invoice-title"
            >
                <header className="f7-modal-header">
                    <div>
                        <span className="f7-eyebrow">Invoice Management</span>
                        <h2 id="f7-create-invoice-title">Generate Invoice</h2>
                        <p>
                            Create an invoice from an approved repair case and
                            its accepted quotation.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="f7-modal-close"
                        onClick={onClose}
                        disabled={submitting}
                        aria-label="Close generate invoice modal"
                    >
                        ×
                    </button>
                </header>

                <form className="f7-modal-form" onSubmit={handleSubmit}>
                    <div className="f7-modal-body">
                        <div className="f7-field">
                            <label htmlFor="f7-repair-case-id">
                                Repair Case ID *
                            </label>
                            <input
                                id="f7-repair-case-id"
                                type="text"
                                value={repairCaseId}
                                onChange={(event) =>
                                    setRepairCaseId(event.target.value)
                                }
                                placeholder="e.g. 674f12a8b9c3e2014d5f8910"
                                disabled={submitting}
                                required
                                autoFocus
                            />
                            <small>
                                The repair case must be approved with an
                                accepted quotation and linked customer account.
                            </small>
                        </div>

                        <div className="f7-field">
                            <label htmlFor="f7-quotation-version">
                                Quotation Version (Optional)
                            </label>
                            <input
                                id="f7-quotation-version"
                                type="number"
                                min="1"
                                step="1"
                                value={quotationVersion}
                                onChange={(event) =>
                                    setQuotationVersion(event.target.value)
                                }
                                placeholder="Leave blank for latest accepted version"
                                disabled={submitting}
                            />
                            <small>
                                Specify a positive integer only if targeting an
                                earlier accepted quotation.
                            </small>
                        </div>

                        {error && (
                            <div className="f7-alert" role="alert">
                                <p>{error}</p>
                                {existingInvoiceId && (
                                    <div className="f7-alert-actions">
                                        <button
                                            type="button"
                                            className="f7-btn-secondary"
                                            onClick={() =>
                                                onOpenExisting(existingInvoiceId)
                                            }
                                        >
                                            Open Existing Invoice
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <footer className="f7-modal-footer">
                        <button
                            type="button"
                            className="f7-btn-secondary"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="f7-btn-primary"
                            disabled={submitting}
                        >
                            {submitting ? "Generating..." : "Generate Invoice"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
};

/* ---------- Modal: Adjust Invoice ---------- */
const InvoiceAdjustmentModal = ({ invoice, onClose, onAdjusted }) => {
    const [adjustmentType, setAdjustmentType] = useState("Discount");
    const [amount, setAmount] = useState("");
    const [reason, setReason] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const parsedAmountPaisa = parseBdtToPaisa(amount);
    const currentTotal = Number(invoice.totalAmountPaisa || 0);
    const currentPaid = Number(invoice.paidAmountPaisa || 0);

    const hasValidPreview = parsedAmountPaisa !== null && parsedAmountPaisa > 0;
    const projectedTotal = hasValidPreview
        ? currentTotal +
          (adjustmentType === "Discount"
              ? -parsedAmountPaisa
              : parsedAmountPaisa)
        : currentTotal;
    const projectedOutstanding = projectedTotal - currentPaid;
    const invalidDiscount = hasValidPreview && projectedTotal < currentPaid;

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (parsedAmountPaisa === null || parsedAmountPaisa <= 0) {
            setError(
                "Enter a valid positive BDT amount with up to two decimal places."
            );
            return;
        }

        if (projectedTotal < currentPaid || projectedTotal < 0) {
            setError(
                "Adjustment cannot reduce the invoice below the amount already paid."
            );
            return;
        }

        if (!reason.trim()) {
            setError("Please provide a reason for this adjustment.");
            return;
        }

        try {
            setSubmitting(true);

            const result = await addInvoiceAdjustment(
                invoice._id,
                adjustmentType,
                parsedAmountPaisa / 100,
                reason.trim()
            );

            onAdjusted(
                result.message || "Invoice adjustment recorded successfully."
            );
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    "Unable to apply invoice adjustment."
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="f7-modal-backdrop f7-modal-backdrop--nested"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !submitting) {
                    onClose();
                }
            }}
        >
            <section
                className="f7-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f7-adjust-invoice-title"
            >
                <header className="f7-modal-header">
                    <div>
                        <span className="f7-eyebrow">Invoice Adjustment</span>
                        <h2 id="f7-adjust-invoice-title">
                            {invoice.invoiceNumber}
                        </h2>
                        <p>
                            Record an approved discount or additional charge.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="f7-modal-close"
                        onClick={onClose}
                        disabled={submitting}
                        aria-label="Close adjustment modal"
                    >
                        ×
                    </button>
                </header>

                <form className="f7-modal-form" onSubmit={handleSubmit}>
                    <div className="f7-modal-body">
                        <div className="f7-info-grid">
                            <div className="f7-info-item">
                                <span>Current Total</span>
                                <strong className="f7-money">
                                    {formatBDT(currentTotal)}
                                </strong>
                            </div>
                            <div className="f7-info-item">
                                <span>Already Paid</span>
                                <strong className="f7-money">
                                    {formatBDT(currentPaid)}
                                </strong>
                            </div>
                            <div className="f7-info-item">
                                <span>Outstanding</span>
                                <strong className="f7-money">
                                    {formatBDT(invoice.outstandingAmountPaisa)}
                                </strong>
                            </div>
                        </div>

                        <div className="f7-form-grid">
                            <div className="f7-field">
                                <label htmlFor="f7-adj-type">
                                    Adjustment Type *
                                </label>
                                <select
                                    id="f7-adj-type"
                                    value={adjustmentType}
                                    onChange={(event) => {
                                        setAdjustmentType(event.target.value);
                                        setError("");
                                    }}
                                    disabled={submitting}
                                >
                                    <option value="Discount">Discount</option>
                                    <option value="Additional Charge">
                                        Additional Charge
                                    </option>
                                </select>
                            </div>

                            <div className="f7-field">
                                <label htmlFor="f7-adj-amount">
                                    Amount (BDT) *
                                </label>
                                <input
                                    id="f7-adj-amount"
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={amount}
                                    onChange={(event) => {
                                        setAmount(event.target.value);
                                        setError("");
                                    }}
                                    placeholder="0.00"
                                    disabled={submitting}
                                    required
                                    autoFocus
                                />
                            </div>
                        </div>

                        {hasValidPreview && (
                            <div className="f7-preview-grid">
                                <div>
                                    <span>Projected Total</span>
                                    <strong
                                        className={
                                            invalidDiscount
                                                ? "f7-preview-invalid"
                                                : undefined
                                        }
                                    >
                                        {formatBDT(projectedTotal)}
                                    </strong>
                                </div>
                                <div>
                                    <span>Projected Outstanding</span>
                                    <strong
                                        className={
                                            invalidDiscount
                                                ? "f7-preview-invalid"
                                                : undefined
                                        }
                                    >
                                        {formatBDT(
                                            Math.max(0, projectedOutstanding)
                                        )}
                                    </strong>
                                </div>
                            </div>
                        )}

                        <div className="f7-field">
                            <label htmlFor="f7-adj-reason">Reason *</label>
                            <textarea
                                id="f7-adj-reason"
                                rows={3}
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="Explain why this adjustment is being applied..."
                                disabled={submitting}
                                required
                            />
                        </div>

                        {error && (
                            <div className="f7-alert" role="alert">
                                {error}
                            </div>
                        )}
                    </div>

                    <footer className="f7-modal-footer">
                        <button
                            type="button"
                            className="f7-btn-secondary"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="f7-btn-primary"
                            disabled={submitting || invalidDiscount}
                        >
                            {submitting ? "Applying..." : "Apply Adjustment"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
};

/* ---------- Modal: Invoice Details ---------- */
const InvoiceDetailsModal = ({
    invoice,
    loading,
    error,
    role,
    feedback,
    onDismissFeedback,
    onRetry,
    onClose,
    onOpenAdjust,
    onPaymentRecorded,
    onSelectPayment,
    paymentRefreshKey,
}) => {
    const canManage = ["Manager", "Admin"].includes(role);
    const canAdjust =
        canManage && invoice && !["Paid", "Void"].includes(invoice.status);
    const statusClass = getStatusClass(invoice?.status);

    return (
        <div
            className="f7-modal-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                className="f7-modal f7-modal--wide"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f7-invoice-modal-title"
            >
                <header className="f7-modal-header">
                    <div>
                        <span className="f7-eyebrow">Invoice Details</span>
                        <h2 id="f7-invoice-modal-title">
                            {invoice?.invoiceNumber || "Invoice Details"}
                        </h2>
                        <p>
                            {invoice
                                ? `Issued on ${formatInvoiceDate(
                                      invoice.issuedAt
                                  )}`
                                : "Loading invoice record."}
                        </p>
                    </div>

                    <div className="f7-modal-header-right">
                        {invoice && (
                            <span className={`f7-status ${statusClass}`}>
                                {invoice.status}
                            </span>
                        )}
                        {canAdjust && (
                            <button
                                type="button"
                                className="f7-btn-primary"
                                onClick={onOpenAdjust}
                            >
                                Adjust Invoice
                            </button>
                        )}
                        <button
                            type="button"
                            className="f7-modal-close"
                            onClick={onClose}
                            aria-label="Close invoice details"
                        >
                            ×
                        </button>
                    </div>
                </header>

                <div className="f7-modal-body">
                    {feedback && (
                        <div className="f7-banner-success" role="status">
                            <span>{feedback}</span>
                            <button
                                type="button"
                                className="f7-banner-close"
                                onClick={onDismissFeedback}
                                aria-label="Dismiss message"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    {loading ? (
                        <div className="f7-state">
                            <div className="f7-spinner" aria-hidden="true" />
                            <p>Loading invoice details...</p>
                        </div>
                    ) : error || !invoice ? (
                        <div className="f7-alert" role="alert">
                            <h3>Invoice unavailable</h3>
                            <p>
                                {error ||
                                    "The requested invoice could not be found."}
                            </p>
                            <div className="f7-alert-actions">
                                <button
                                    type="button"
                                    className="f7-btn-secondary"
                                    onClick={onRetry}
                                >
                                    Try Again
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="f7-stats">
                                <div className="f7-stat-card">
                                    <span>Invoice Total</span>
                                    <strong>
                                        {formatBDT(invoice.totalAmountPaisa)}
                                    </strong>
                                </div>
                                <div className="f7-stat-card f7-stat-card--success">
                                    <span>Amount Paid</span>
                                    <strong>
                                        {formatBDT(invoice.paidAmountPaisa)}
                                    </strong>
                                </div>
                                <div className="f7-stat-card f7-stat-card--accent">
                                    <span>Outstanding Balance</span>
                                    <strong>
                                        {formatBDT(
                                            invoice.outstandingAmountPaisa
                                        )}
                                    </strong>
                                </div>
                            </div>

                            <section className="f7-card">
                                <div className="f7-section-heading">
                                    <div>
                                        <h3>Invoice Information</h3>
                                        <p>
                                            Customer and quotation metadata for
                                            this invoice.
                                        </p>
                                    </div>
                                </div>

                                <div className="f7-info-grid">
                                    <div className="f7-info-item">
                                        <span>Invoice Number</span>
                                        <strong>{invoice.invoiceNumber}</strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Quotation Version</span>
                                        <strong>
                                            Version {invoice.quotationVersion}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Customer</span>
                                        <strong>
                                            {invoice.customer?.fullName || "—"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Customer Email</span>
                                        <strong>
                                            {invoice.customer?.email || "—"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Customer Phone</span>
                                        <strong>
                                            {invoice.customer?.phone || "—"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Issued By</span>
                                        <strong>
                                            {invoice.createdBy?.fullName
                                                ? `${invoice.createdBy.fullName}${
                                                      invoice.createdBy.role
                                                          ? ` (${invoice.createdBy.role})`
                                                          : ""
                                                  }`
                                                : "—"}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Issued Date</span>
                                        <strong>
                                            {formatInvoiceDate(invoice.issuedAt)}
                                        </strong>
                                    </div>
                                    <div className="f7-info-item">
                                        <span>Due Date</span>
                                        <strong>
                                            {formatInvoiceDate(invoice.dueDate)}
                                        </strong>
                                    </div>
                                </div>
                            </section>

                            <section className="f7-card">
                                <div className="f7-section-heading">
                                    <div>
                                        <h3>Invoice Items</h3>
                                        <p>
                                            Approved parts and labour included
                                            in this invoice.
                                        </p>
                                    </div>
                                </div>

                                <div className="f7-table-wrap">
                                    <table className="f7-table">
                                        <thead>
                                            <tr>
                                                <th>Description</th>
                                                <th>Type</th>
                                                <th>Qty</th>
                                                <th className="f7-align-right">
                                                    Unit Price
                                                </th>
                                                <th className="f7-align-right">
                                                    Line Total
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(invoice.items || []).map(
                                                (item, index) => (
                                                    <tr
                                                        key={`${item.description}-${index}`}
                                                    >
                                                        <td data-label="Description">
                                                            <strong>
                                                                {
                                                                    item.description
                                                                }
                                                            </strong>
                                                        </td>
                                                        <td data-label="Type">
                                                            {item.itemType}
                                                        </td>
                                                        <td data-label="Qty">
                                                            {item.quantity}
                                                        </td>
                                                        <td
                                                            data-label="Unit Price"
                                                            className="f7-align-right f7-money"
                                                        >
                                                            {formatBDT(
                                                                item.unitPricePaisa
                                                            )}
                                                        </td>
                                                        <td
                                                            data-label="Line Total"
                                                            className="f7-align-right f7-money"
                                                        >
                                                            <strong>
                                                                {formatBDT(
                                                                    item.lineTotalPaisa
                                                                )}
                                                            </strong>
                                                        </td>
                                                    </tr>
                                                )
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="f7-invoice-total-row">
                                    <span>Subtotal</span>
                                    <strong>
                                        {formatBDT(invoice.subtotalPaisa)}
                                    </strong>
                                </div>
                            </section>

                            <section className="f7-card">
                                <div className="f7-section-heading">
                                    <div>
                                        <h3>Adjustments</h3>
                                        <p>
                                            Approved discounts and additional
                                            charges.
                                        </p>
                                    </div>
                                </div>

                                {invoice.adjustments?.length > 0 ? (
                                    <div className="f7-table-wrap">
                                        <table className="f7-table">
                                            <thead>
                                                <tr>
                                                    <th>Type</th>
                                                    <th>Reason</th>
                                                    <th>Approved</th>
                                                    <th className="f7-align-right">
                                                        Amount
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {invoice.adjustments.map(
                                                    (adjustment, index) => {
                                                        const isDiscount =
                                                            adjustment.adjustmentType ===
                                                            "Discount";
                                                        return (
                                                            <tr
                                                                key={`${
                                                                    adjustment.approvedAt ||
                                                                    "adj"
                                                                }-${index}`}
                                                            >
                                                                <td data-label="Type">
                                                                    <span
                                                                        className={`f7-adjustment-type ${
                                                                            isDiscount
                                                                                ? "f7-adjustment-type--discount"
                                                                                : "f7-adjustment-type--charge"
                                                                        }`}
                                                                    >
                                                                        {
                                                                            adjustment.adjustmentType
                                                                        }
                                                                    </span>
                                                                </td>
                                                                <td data-label="Reason">
                                                                    {
                                                                        adjustment.reason
                                                                    }
                                                                </td>
                                                                <td data-label="Approved">
                                                                    {formatInvoiceDate(
                                                                        adjustment.approvedAt
                                                                    )}
                                                                </td>
                                                                <td
                                                                    data-label="Amount"
                                                                    className="f7-align-right f7-money"
                                                                >
                                                                    <span
                                                                        className={
                                                                            isDiscount
                                                                                ? "f7-amount-discount"
                                                                                : "f7-amount-charge"
                                                                        }
                                                                    >
                                                                        {isDiscount
                                                                            ? "−"
                                                                            : "+"}
                                                                        {formatBDT(
                                                                            adjustment.amountPaisa
                                                                        )}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        );
                                                    }
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <p className="f7-payment-note">
                                        No adjustments have been applied to this
                                        invoice.
                                    </p>
                                )}

                                <div className="f7-invoice-total-row f7-invoice-total-row--grand">
                                    <span>Final Invoice Total</span>
                                    <strong>
                                        {formatBDT(invoice.totalAmountPaisa)}
                                    </strong>
                                </div>
                            </section>

                            {invoice.status === "Paid" && (
                                <div className="f7-banner-success">
                                    This invoice has been fully paid.
                                </div>
                            )}

                            {invoice.status === "Void" && (
                                <div className="f7-alert">
                                    This invoice has been voided and no longer
                                    accepts payments or adjustments.
                                </div>
                            )}

                            <CustomerPaymentSection invoice={invoice} />

                            <ManualPaymentSection
                                invoice={invoice}
                                onPaymentRecorded={onPaymentRecorded}
                            />

                            <PaymentHistorySection
                                invoiceId={invoice._id}
                                refreshKey={paymentRefreshKey}
                                onSelectPayment={onSelectPayment}
                            />
                        </>
                    )}
                </div>

                <footer className="f7-modal-footer">
                    <button
                        type="button"
                        className="f7-btn-secondary"
                        onClick={onClose}
                    >
                        Close
                    </button>
                </footer>
            </section>
        </div>
    );
};

/* ---------- Main Page ---------- */
export default function InvoiceListPage({
    initialModal = null,
    initialInvoiceId = null,
    initialAdjustOpen = false,
}) {
    const navigate = useNavigate();
    const location = useLocation();
    const role = getSession()?.user?.role;
    const canManage = ["Manager", "Admin"].includes(role);

    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [toast, setToast] = useState(location.state?.message || "");

    const [createOpen, setCreateOpen] = useState(
        initialModal === "create" && canManage
    );
    const [selectedInvoiceId, setSelectedInvoiceId] = useState(
        initialInvoiceId || null
    );
    const [adjustOpen, setAdjustOpen] = useState(
        Boolean(initialInvoiceId && initialAdjustOpen && canManage)
    );
    const [activePaymentId, setActivePaymentId] = useState(null);

    const [activeInvoice, setActiveInvoice] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailError, setDetailError] = useState("");
    const [detailFeedback, setDetailFeedback] = useState("");
    const [paymentRefreshKey, setPaymentRefreshKey] = useState(0);

    // Sync props when navigating directly between /invoices, /invoices/new, /invoices/:id, /invoices/:id/adjustments
    const routeKey = `${initialModal}:${initialInvoiceId}:${initialAdjustOpen}:${canManage}:${location.key}`;
    const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
    if (routeKey !== prevRouteKey) {
        setPrevRouteKey(routeKey);
        setCreateOpen(initialModal === "create" && canManage);
        setSelectedInvoiceId(initialInvoiceId || null);
        setAdjustOpen(Boolean(initialInvoiceId && initialAdjustOpen && canManage));
        setActivePaymentId(null);
        if (!initialInvoiceId) {
            setActiveInvoice(null);
            setDetailError("");
            setDetailFeedback("");
        }
        if (location.state?.message) {
            setDetailFeedback(location.state.message);
            setToast(location.state.message);
        }
    }

    const loadInvoices = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const data = await getInvoices();
            setInvoices(data.invoices || []);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    "Unable to load invoices. Please try again."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadInvoices();
    }, [loadInvoices]);

    const loadActiveInvoice = useCallback(async (invoiceId) => {
        if (!invoiceId) {
            setActiveInvoice(null);
            setDetailError("");
            return;
        }

        try {
            setDetailLoading(true);
            setDetailError("");

            const data = await getInvoiceById(invoiceId);
            setActiveInvoice(data.invoice || null);
        } catch (err) {
            setActiveInvoice(null);
            setDetailError(
                err.response?.data?.message ||
                    "Unable to retrieve this invoice."
            );
        } finally {
            setDetailLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!selectedInvoiceId) {
            setActiveInvoice(null);
            setDetailError("");
            setDetailFeedback("");
            return;
        }
        loadActiveInvoice(selectedInvoiceId);
    }, [selectedInvoiceId, loadActiveInvoice]);

    const hasOpenModal =
        createOpen || Boolean(selectedInvoiceId) || adjustOpen || Boolean(activePaymentId);

    // Body scroll lock while any modal is open
    useEffect(() => {
        if (!hasOpenModal) return undefined;

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, [hasOpenModal]);

    const closeCreateModal = useCallback(() => {
        setCreateOpen(false);
        if (initialModal === "create") {
            navigate("/invoices", { replace: true });
        }
    }, [initialModal, navigate]);

    const closeAdjustModal = useCallback(() => {
        setAdjustOpen(false);
        if (initialAdjustOpen && selectedInvoiceId) {
            navigate(`/invoices/${selectedInvoiceId}`, { replace: true });
        }
    }, [initialAdjustOpen, navigate, selectedInvoiceId]);

    const closeInvoiceModal = useCallback(() => {
        setAdjustOpen(false);
        setActivePaymentId(null);
        setSelectedInvoiceId(null);
        if (initialInvoiceId) {
            navigate("/invoices", { replace: true });
        }
    }, [initialInvoiceId, navigate]);

    // Single Escape handler ensures only the topmost modal closes
    useEffect(() => {
        if (!hasOpenModal) return undefined;

        const handleKeyDown = (event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();

            if (activePaymentId) {
                setActivePaymentId(null);
            } else if (adjustOpen) {
                closeAdjustModal();
            } else if (selectedInvoiceId) {
                closeInvoiceModal();
            } else if (createOpen) {
                closeCreateModal();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [
        hasOpenModal,
        activePaymentId,
        adjustOpen,
        selectedInvoiceId,
        createOpen,
        closeAdjustModal,
        closeInvoiceModal,
        closeCreateModal,
    ]);

    const filteredInvoices = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();

        return invoices.filter((invoice) => {
            const matchesStatus =
                statusFilter === "All" || invoice.status === statusFilter;

            if (!matchesStatus) return false;
            if (!needle) return true;

            const haystack = [
                invoice.invoiceNumber,
                invoice.customer?.fullName,
                invoice.customer?.email,
                `v${invoice.quotationVersion}`,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return haystack.includes(needle);
        });
    }, [invoices, searchQuery, statusFilter]);

    const totalOutstanding = useMemo(
        () =>
            invoices.reduce(
                (sum, invoice) => sum + (invoice.outstandingAmountPaisa || 0),
                0
            ),
        [invoices]
    );

    const totalPaid = useMemo(
        () =>
            invoices.reduce(
                (sum, invoice) => sum + (invoice.paidAmountPaisa || 0),
                0
            ),
        [invoices]
    );

    const handleInvoiceCreated = async (newInvoice, message) => {
        setCreateOpen(false);
        setToast(message);
        setDetailFeedback(message);
        await loadInvoices();

        if (newInvoice?._id) {
            if (initialModal === "create") {
                navigate(`/invoices/${newInvoice._id}`, {
                    replace: true,
                    state: { message },
                });
            } else {
                setSelectedInvoiceId(newInvoice._id);
            }
        } else if (initialModal === "create") {
            navigate("/invoices", { replace: true });
        }
    };

    const handleOpenExistingInvoice = (invoiceId) => {
        setCreateOpen(false);
        if (initialModal === "create") {
            navigate(`/invoices/${invoiceId}`, { replace: true });
        } else {
            setSelectedInvoiceId(invoiceId);
        }
    };

    const handleAdjusted = async (message) => {
        setAdjustOpen(false);
        setDetailFeedback(message);
        setToast(message);

        await Promise.all([
            loadActiveInvoice(selectedInvoiceId),
            loadInvoices(),
        ]);

        if (initialAdjustOpen && selectedInvoiceId) {
            navigate(`/invoices/${selectedInvoiceId}`, { replace: true });
        }
    };

    const handlePaymentRecorded = async (_payment, message) => {
        setDetailFeedback(message);
        setToast(message);
        setPaymentRefreshKey((key) => key + 1);
        await Promise.all([
            loadActiveInvoice(selectedInvoiceId),
            loadInvoices(),
        ]);
    };

    const handlePaymentApproved = async (message) => {
        setDetailFeedback(
            message || "Held payment approved and reconciled."
        );
        setToast(message || "Held payment approved and reconciled.");
        setPaymentRefreshKey((key) => key + 1);
        await Promise.all([
            loadActiveInvoice(selectedInvoiceId),
            loadInvoices(),
        ]);
    };

    const canShowAdjustModal =
        adjustOpen &&
        canManage &&
        activeInvoice &&
        !["Paid", "Void"].includes(activeInvoice.status);

    return (
        <section className="f7-page">
            <header className="f7-header">
                <div>
                    <span className="f7-eyebrow">Financial Management</span>
                    <h1>
                        {role === "Customer"
                            ? "My Repair Invoices"
                            : "Invoice Management"}
                    </h1>
                    <p>
                        {role === "Customer"
                            ? "View your repair invoices, payment progress, and outstanding balances."
                            : "Generate customer invoices, apply adjustments, and reconcile balances."}
                    </p>
                </div>

                <div className="f7-header-actions">
                    <button
                        type="button"
                        className="f7-btn-secondary"
                        onClick={loadInvoices}
                        disabled={loading}
                    >
                        Refresh
                    </button>

                    {canManage && (
                        <button
                            type="button"
                            className="f7-btn-primary"
                            onClick={() => setCreateOpen(true)}
                        >
                            <span aria-hidden="true">+</span>
                            Generate Invoice
                        </button>
                    )}
                </div>
            </header>

            {toast && (
                <div className="f7-banner-success" role="status">
                    <span>{toast}</span>
                    <button
                        type="button"
                        className="f7-banner-close"
                        onClick={() => setToast("")}
                        aria-label="Dismiss notification"
                    >
                        ×
                    </button>
                </div>
            )}

            <div className="f7-stats">
                <article className="f7-stat-card">
                    <span>Total Invoices</span>
                    <strong>{invoices.length}</strong>
                    <small>Invoices on file</small>
                </article>
                <article className="f7-stat-card f7-stat-card--success">
                    <span>Total Paid</span>
                    <strong>{formatBDT(totalPaid)}</strong>
                    <small>Payments reconciled</small>
                </article>
                <article className="f7-stat-card f7-stat-card--accent">
                    <span>Outstanding</span>
                    <strong>{formatBDT(totalOutstanding)}</strong>
                    <small>Remaining balance</small>
                </article>
            </div>

            <section className="f7-card">
                <div className="f7-section-heading">
                    <div>
                        <h2>All Invoices</h2>
                        <p>
                            Select any invoice to view line items, adjustments,
                            or record payments.
                        </p>
                    </div>
                    <span className="f7-count-pill">
                        {filteredInvoices.length} of {invoices.length} shown
                    </span>
                </div>

                {!loading && !error && invoices.length > 0 && (
                    <div className="f7-toolbar">
                        <input
                            type="search"
                            className="f7-search-input"
                            value={searchQuery}
                            onChange={(event) =>
                                setSearchQuery(event.target.value)
                            }
                            placeholder={
                                role === "Customer"
                                    ? "Search by invoice number or version..."
                                    : "Search by invoice #, customer name, or email..."
                            }
                            aria-label="Search invoices"
                        />

                        <div
                            className="f7-filter-chips"
                            role="group"
                            aria-label="Filter invoices by status"
                        >
                            {STATUS_FILTERS.map((status) => (
                                <button
                                    key={status}
                                    type="button"
                                    className={`f7-chip${
                                        statusFilter === status ? " active" : ""
                                    }`}
                                    onClick={() => setStatusFilter(status)}
                                >
                                    {status}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {loading ? (
                    <div className="f7-state">
                        <div className="f7-spinner" aria-hidden="true" />
                        <p>Loading invoices...</p>
                    </div>
                ) : error ? (
                    <div className="f7-alert" role="alert">
                        <h3>Unable to load invoices</h3>
                        <p>{error}</p>
                        <div className="f7-alert-actions">
                            <button
                                type="button"
                                className="f7-btn-secondary"
                                onClick={loadInvoices}
                            >
                                Try Again
                            </button>
                        </div>
                    </div>
                ) : invoices.length === 0 ? (
                    <div className="f7-state">
                        <div className="f7-state-icon" aria-hidden="true">৳</div>
                        <h3>No invoices yet</h3>
                        <p>
                            {role === "Customer"
                                ? "Your repair invoices will appear here once they are issued."
                                : "Generate an invoice from an approved repair case to get started."}
                        </p>
                    </div>
                ) : filteredInvoices.length === 0 ? (
                    <div className="f7-state">
                        <h3>No matching invoices</h3>
                        <p>
                            Adjust your search term or status filter to see more
                            invoices.
                        </p>
                        <button
                            type="button"
                            className="f7-btn-secondary"
                            onClick={() => {
                                setSearchQuery("");
                                setStatusFilter("All");
                            }}
                        >
                            Clear Filters
                        </button>
                    </div>
                ) : (
                    <div className="f7-table-wrap">
                        <table className="f7-table">
                            <thead>
                                <tr>
                                    <th>Invoice</th>
                                    {role !== "Customer" && <th>Customer</th>}
                                    <th>Issued Date</th>
                                    <th className="f7-align-right">Total</th>
                                    <th className="f7-align-right">
                                        Outstanding
                                    </th>
                                    <th>Status</th>
                                    <th className="f7-align-right">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredInvoices.map((invoice) => (
                                    <tr key={invoice._id}>
                                        <td data-label="Invoice">
                                            <div className="f7-cell-primary">
                                                <strong>
                                                    {invoice.invoiceNumber}
                                                </strong>
                                                <small>
                                                    Quotation v
                                                    {invoice.quotationVersion}
                                                </small>
                                            </div>
                                        </td>

                                        {role !== "Customer" && (
                                            <td data-label="Customer">
                                                <div className="f7-cell-primary">
                                                    <strong>
                                                        {invoice.customer
                                                            ?.fullName ||
                                                            "Customer"}
                                                    </strong>
                                                    <small>
                                                        {invoice.customer
                                                            ?.email || "—"}
                                                    </small>
                                                </div>
                                            </td>
                                        )}

                                        <td data-label="Issued Date">
                                            {formatInvoiceDate(invoice.issuedAt)}
                                        </td>

                                        <td
                                            data-label="Total"
                                            className="f7-align-right f7-money"
                                        >
                                            <strong>
                                                {formatBDT(
                                                    invoice.totalAmountPaisa
                                                )}
                                            </strong>
                                        </td>

                                        <td
                                            data-label="Outstanding"
                                            className="f7-align-right f7-money"
                                        >
                                            <strong>
                                                {formatBDT(
                                                    invoice.outstandingAmountPaisa
                                                )}
                                            </strong>
                                        </td>

                                        <td data-label="Status">
                                            <span
                                                className={`f7-status ${getStatusClass(
                                                    invoice.status
                                                )}`}
                                            >
                                                {invoice.status}
                                            </span>
                                        </td>

                                        <td
                                            data-label="Action"
                                            className="f7-align-right"
                                        >
                                            <button
                                                type="button"
                                                className="f7-table-btn"
                                                onClick={() => {
                                                    setDetailFeedback("");
                                                    setSelectedInvoiceId(
                                                        invoice._id
                                                    );
                                                }}
                                            >
                                                View Details →
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {createOpen && canManage && (
                <CreateInvoiceModal
                    onClose={closeCreateModal}
                    onCreated={handleInvoiceCreated}
                    onOpenExisting={handleOpenExistingInvoice}
                />
            )}

            {selectedInvoiceId && (
                <InvoiceDetailsModal
                    invoice={activeInvoice}
                    loading={detailLoading}
                    error={detailError}
                    role={role}
                    feedback={detailFeedback}
                    onDismissFeedback={() => setDetailFeedback("")}
                    onRetry={() => loadActiveInvoice(selectedInvoiceId)}
                    onClose={closeInvoiceModal}
                    onOpenAdjust={() => setAdjustOpen(true)}
                    onPaymentRecorded={handlePaymentRecorded}
                    onSelectPayment={(paymentId) =>
                        setActivePaymentId(paymentId)
                    }
                    paymentRefreshKey={paymentRefreshKey}
                />
            )}

            {canShowAdjustModal && (
                <InvoiceAdjustmentModal
                    invoice={activeInvoice}
                    onClose={closeAdjustModal}
                    onAdjusted={handleAdjusted}
                />
            )}

            {activePaymentId && (
                <PaymentDetailsModal
                    paymentId={activePaymentId}
                    nested
                    closeOnEscape={false}
                    onClose={() => setActivePaymentId(null)}
                    onApproved={handlePaymentApproved}
                />
            )}
        </section>
    );
}