import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getSession } from "../utils/authSession";
import { createInvoice } from "../services/invoicingService";
import "../styles/invoicing.css";
import "../styles/f7-rebuild.css";

export default function InvoiceCreatePage() {
    const navigate = useNavigate();
    const role = getSession()?.user?.role;

    const [repairCaseId, setRepairCaseId] = useState("");
    const [quotationVersion, setQuotationVersion] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    if (!["Manager", "Admin"].includes(role)) {
        return (
            <section className="farah-intake admin-intake repair-page f7-finance-page">
                <div className="intake-assessment-card">
                    <div className="repair-alert" role="alert">
                        <h3>Access restricted</h3>
                        <p>Only Managers and Admins can generate invoices.</p>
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

        if (!repairCaseId.trim()) {
            setError("Please enter a repair case ID.");
            return;
        }

        if (!/^[a-fA-F0-9]{24}$/.test(repairCaseId.trim())) {
            setError(
                "Invalid Repair Case ID. Enter the 24-character MongoDB ID, not the invoice number."
            );
            return;
        }

        if (
            quotationVersion &&
            (!Number.isInteger(Number(quotationVersion)) ||
                Number(quotationVersion) < 1)
        ) {
            setError("Quotation version must be a positive whole number.");
            return;
        }

        try {
            setLoading(true);
            setError("");

            const result = await createInvoice(
                repairCaseId.trim(),
                quotationVersion
            );

            navigate(`/invoices/${result.invoice._id}`, {
                replace: true,
                state: {
                    message: "Invoice generated successfully.",
                },
            });
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to generate the invoice."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="farah-intake admin-intake repair-page f7-finance-page">
            <div className="repair-page-header">
                <Link to="/invoices" className="repair-secondary-btn">
                    ← Back to Invoices
                </Link>
            </div>

            <header className="intake-page-header repair-page-header">
                <div>
                    <span className="intake-eyebrow">INVOICE MANAGEMENT</span>
                    <h1>Generate Invoice</h1>
                    <p>
                        Create an invoice from an approved repair case and
                        its accepted quotation.
                    </p>
                </div>
            </header>

            <form className="intake-assessment-card" onSubmit={handleSubmit}>
                <div className="intake-section-heading">
                    <div>
                        <span className="intake-eyebrow">NEW INVOICE</span>
                        <h2>Repair Case Information</h2>
                        <p>
                            Enter the repair case linked to the accepted
                            quotation.
                        </p>
                    </div>
                </div>

                <div className="intake-form-grid">
                    <div className="repair-field">
                        <label htmlFor="repairCaseId">
                            Repair Case ID *
                        </label>
                        <input
                            id="repairCaseId"
                            type="text"
                            value={repairCaseId}
                            onChange={(event) =>
                                setRepairCaseId(event.target.value)
                            }
                            placeholder="Enter the MongoDB repair case ID"
                            required
                        />
                        <small>
                            The repair case must be approved and have an
                            accepted quotation.
                        </small>
                    </div>

                    <div className="repair-field">
                        <label htmlFor="quotationVersion">
                            Quotation Version
                        </label>
                        <input
                            id="quotationVersion"
                            type="number"
                            min="1"
                            step="1"
                            value={quotationVersion}
                            onChange={(event) =>
                                setQuotationVersion(event.target.value)
                            }
                            placeholder="Optional quotation version"
                        />
                        <small>
                            Leave blank to use the latest accepted quotation.
                        </small>
                    </div>
                </div>

                {error && (
                    <div className="repair-alert" role="alert">
                        {error}
                    </div>
                )}

                <div className="intake-form-actions">
                    <Link
                        to="/invoices"
                        className="repair-secondary-btn"
                    >
                        Cancel
                    </Link>

                    <button
                        type="submit"
                        className="repair-primary-btn"
                        disabled={loading}
                    >
                        {loading ? "Generating..." : "Generate Invoice"}
                    </button>
                </div>
            </form>
        </section>
    );
}