import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getSession } from "../utils/authSession";

import {
    getInvoiceById,
    addInvoiceAdjustment,
    formatBDT,
} from "../services/invoicingService";

import "../styles/invoicing.css";
import "../styles/f7-rebuild.css";

export default function InvoiceAdjustmentPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const role = getSession()?.user?.role;

    const [invoice, setInvoice] = useState(null);
    const [adjustmentType, setAdjustmentType] = useState("Discount");
    const [amount, setAmount] = useState("");
    const [reason, setReason] = useState("");
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        const loadInvoice = async () => {
            try {
                const result = await getInvoiceById(id);
                if (active) setInvoice(result.invoice);
            } catch (err) {
                if (active) {
                    setError(
                        err.response?.data?.message ||
                        "Unable to load invoice."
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

    if (!["Manager", "Admin"].includes(role)) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <div className="repair-alert" role="alert">
                        <h3>Access restricted</h3>
                        <p>Only Managers and Admins can adjust invoices.</p>
                    </div>
                    <Link to="/invoices" className="repair-primary-btn">
                        Back to Invoices
                    </Link>
                </div>
            </section>
        );
    }

    const handleSubmit = async (event) => {
        event.preventDefault();

        const numericAmount = Number(amount);

        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            setError("Enter a valid positive adjustment amount.");
            return;
        }

        if (!reason.trim()) {
            setError("Please provide a reason for this adjustment.");
            return;
        }

        try {
            setSubmitting(true);
            setError("");

            await addInvoiceAdjustment(
                id,
                adjustmentType,
                numericAmount,
                reason.trim()
            );

            navigate(`/invoices/${id}`, {
                replace: true,
                state: {
                    message: "Invoice adjustment recorded successfully.",
                },
            });
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to apply invoice adjustment."
            );
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-case-card repair-list-card">
                    <p>Loading invoice...</p>
                </div>
            </section>
        );
    }

    if (error && !invoice) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <div className="repair-alert" role="alert">
                        <h3>Invoice unavailable</h3>
                        <p>{error}</p>
                    </div>
                    <Link to="/invoices" className="repair-primary-btn">
                        Back to Invoices
                    </Link>
                </div>
            </section>
        );
    }

    if (!invoice || ["Paid", "Void"].includes(invoice.status)) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <h3>Adjustment unavailable</h3>
                    <p>
                        Adjustments cannot be added to fully paid or void
                        invoices.
                    </p>
                    <Link
                        to={`/invoices/${id}`}
                        className="repair-primary-btn"
                    >
                        Back to Invoice
                    </Link>
                </div>
            </section>
        );
    }

    return (
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <div className="repair-page-header">
                <Link
                    to={`/invoices/${id}`}
                    className="repair-secondary-btn"
                >
                    ← Back to Invoice
                </Link>
            </div>

            <header className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">INVOICE MANAGEMENT</span>
                    <h1>Adjust Invoice</h1>
                    <p>{invoice.invoiceNumber}</p>
                </div>
            </header>

            <div className="intake-stats">
                <div className="intake-stat-card">
                    <span>Current Total</span>
                    <strong>{formatBDT(invoice.totalAmountPaisa)}</strong>
                </div>
                <div className="intake-stat-card">
                    <span>Already Paid</span>
                    <strong>{formatBDT(invoice.paidAmountPaisa)}</strong>
                </div>
                <div className="intake-stat-card">
                    <span>Current Outstanding</span>
                    <strong>
                        {formatBDT(invoice.outstandingAmountPaisa)}
                    </strong>
                </div>
            </div>

            <form className="intake-assessment-card" onSubmit={handleSubmit}>
                <div className="intake-section-heading">
                    <div>
                        <span className="intake-eyebrow">INVOICE UPDATE</span>
                        <h2>Adjustment Information</h2>
                        <p>
                            Record an approved discount or additional charge.
                        </p>
                    </div>
                </div>

                <div className="intake-form-grid">
                    <div className="repair-field">
                        <label htmlFor="adjustmentType">
                            Adjustment Type *
                        </label>
                        <select
                            id="adjustmentType"
                            value={adjustmentType}
                            onChange={(event) =>
                                setAdjustmentType(event.target.value)
                            }
                        >
                            <option value="Discount">Discount</option>
                            <option value="Additional Charge">
                                Additional Charge
                            </option>
                        </select>
                    </div>

                    <div className="repair-field">
                        <label htmlFor="adjustmentAmount">
                            Amount (BDT) *
                        </label>
                        <input
                            id="adjustmentAmount"
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={amount}
                            onChange={(event) => setAmount(event.target.value)}
                            placeholder="Enter amount in BDT"
                            required
                        />
                        <small>
                            The backend converts this BDT amount into integer
                            paisa.
                        </small>
                    </div>
                </div>

                <div className="repair-field">
                    <label htmlFor="adjustmentReason">Reason *</label>
                    <textarea
                        id="adjustmentReason"
                        rows="4"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Explain why this adjustment is being applied..."
                        required
                    />
                </div>

                {error && (
                    <div className="repair-alert" role="alert">
                        {error}
                    </div>
                )}

                <div className="intake-form-actions">
                    <Link
                        to={`/invoices/${id}`}
                        className="repair-secondary-btn"
                    >
                        Cancel
                    </Link>
                    <button
                        type="submit"
                        className="repair-primary-btn"
                        disabled={submitting}
                    >
                        {submitting ? "Applying..." : "Apply Adjustment"}
                    </button>
                </div>
            </form>
        </section>
    );
}