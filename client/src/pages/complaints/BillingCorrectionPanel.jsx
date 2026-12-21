import { useState } from "react";
import { applyBillingCorrection } from "../../services/complaintService";

export default function BillingCorrectionPanel({ complaint, onApplied }) {
    const [adjustmentType, setAdjustmentType] = useState("Discount");
    const [amount, setAmount] = useState("");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const canApply =
        ["Manager", "Admin"].includes(
            JSON.parse(localStorage.getItem("repairloop_user") || "{}").role
        ) &&
        complaint.category === "Invoice Charge" &&
        complaint.status === "Resolved" &&
        complaint.resolution?.decision === "Resolved" &&
        complaint.invoice &&
        !complaint.billingCorrection?.approved;

    if (!canApply) return null;

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setSuccess("");

        const numericAmount = Number(amount);

        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            setError("Enter a valid amount greater than zero.");
            return;
        }

        if (!reason.trim()) {
            setError("Please provide a reason for this correction.");
            return;
        }

        try {
            setSaving(true);

            await applyBillingCorrection(complaint._id, {
                adjustmentType,
                amount: amount.trim(),
                reason: reason.trim(),
            });

            setSuccess("Billing correction applied successfully.");
            setAmount("");
            setReason("");

            if (onApplied) await onApplied();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                "Unable to apply billing correction."
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="f14-detail-card">
            <div className="f14-detail-heading">
                <div>
                    <h3>Billing Correction</h3>
                    <p className="f14-muted">
                        Apply an approved adjustment to the linked invoice.
                    </p>
                </div>
            </div>

            <form className="f14-form" onSubmit={handleSubmit}>
                <div className="f14-form-field">
                    <label htmlFor="f14-adjustment-type">
                        Adjustment Type
                    </label>
                    <select
                        id="f14-adjustment-type"
                        value={adjustmentType}
                        onChange={(event) =>
                            setAdjustmentType(event.target.value)
                        }
                        disabled={saving}
                    >
                        <option value="Discount">Discount</option>
                        <option value="Additional Charge">
                            Additional Charge
                        </option>
                    </select>
                </div>

                <div className="f14-form-field">
                    <label htmlFor="f14-adjustment-amount">
                        Amount
                    </label>
                    <input
                        id="f14-adjustment-amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        placeholder="Enter amount"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        disabled={saving}
                        required
                    />
                </div>

                <div className="f14-form-field">
                    <label htmlFor="f14-adjustment-reason">
                        Correction Reason
                    </label>
                    <textarea
                        id="f14-adjustment-reason"
                        rows="4"
                        maxLength="2000"
                        placeholder="Explain why this billing correction is being applied..."
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        disabled={saving}
                        required
                    />
                </div>

                {error && (
                    <div className="f14-feedback f14-feedback-error">
                        {error}
                    </div>
                )}

                {success && (
                    <div className="f14-feedback f14-feedback-success">
                        {success}
                    </div>
                )}

                <div className="f14-form-actions">
                    <button
                        type="submit"
                        className="repair-primary-btn"
                        disabled={saving}
                    >
                        {saving ? "Applying..." : "Apply Billing Correction"}
                    </button>
                </div>
            </form>
        </section>
    );
}