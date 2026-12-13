import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getSession } from "../utils/authSession";
import { createInvoice } from "../services/invoicingService";
import "../styles/invoicing.css";

export default function InvoiceCreatePage() {
    const navigate = useNavigate();
    const role = getSession()?.user?.role;

    const [repairCaseId, setRepairCaseId] = useState("");
    const [quotationVersion, setQuotationVersion] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    if (!["Manager", "Admin"].includes(role)) {
        return (
            <section className="f7-page">
                <div className="f7-state-card f7-error">
                    <h3>Access restricted</h3>
                    <p>Only Managers and Admins can generate invoices.</p>
                    <Link to="/invoices" className="f7-primary-button">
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
        <section className="f7-page">
            <div className="f7-details-topbar">
                <Link to="/invoices" className="f7-back-link">
                    ← Back to Invoices
                </Link>
            </div>

            <div className="f7-page-header">
                <div>
                    <span className="f7-eyebrow">INVOICE MANAGEMENT</span>
                    <h1>Generate Invoice</h1>
                    <p>
                        Create an invoice from an approved repair case
                        and its accepted quotation.
                    </p>
                </div>
            </div>

            <form className="f7-form-card" onSubmit={handleSubmit}>
                <div className="f7-card-heading">
                    <div>
                        <h2>Repair Case Information</h2>
                        <p>
                            Enter the repair case linked to the accepted quotation.
                        </p>
                    </div>
                </div>

                <div className="f7-form-group">
                    <label htmlFor="repairCaseId">Repair Case ID *</label>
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
                        The repair case must be approved and have an accepted quotation.
                    </small>
                </div>

                <div className="f7-form-group">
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
                        placeholder="Leave blank to use the latest accepted quotation"
                    />
                    <small>
                        Optional. If omitted, the backend selects the latest accepted quotation.
                    </small>
                </div>

                {error && (
                    <div className="f7-form-error" role="alert">
                        {error}
                    </div>
                )}

                <div className="f7-form-actions">
                    <Link to="/invoices" className="f7-secondary-button">
                        Cancel
                    </Link>

                    <button
                        type="submit"
                        className="f7-primary-button"
                        disabled={loading}
                    >
                        {loading ? "Generating..." : "Generate Invoice"}
                    </button>
                </div>
            </form>
        </section>
    );
}