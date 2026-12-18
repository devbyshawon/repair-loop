import { useState } from "react";

export default function RequestAdjustmentDialog({ part, api, onClose, onRequested }) {
    const [direction, setDirection] = useState("IN");
    const [quantity, setQuantity] = useState("");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const closeDialog = () => {
        if (!saving) onClose();
    };

    const submitRequest = async (event) => {
        event.preventDefault();
        if (saving || needsCheck) return;
        setError("");

        const numericQuantity = Number(quantity);
        const trimmedReason = reason.trim();
        if (!Number.isSafeInteger(numericQuantity) || numericQuantity <= 0) {
            setError("Enter a positive whole number for quantity.");
            return;
        }
        if (!trimmedReason || trimmedReason.length > 1000) {
            setError("Enter a reason between 1 and 1000 characters.");
            return;
        }

        setSaving(true);
        try {
            await api.requestAdjustment(part._id, {
                direction,
                quantity: numericQuantity,
                reason: trimmedReason,
            });
        } catch (requestError) {
            const status = requestError.response?.status;
            if (!status || status >= 500) {
                setNeedsCheck(true);
                setError("Could not confirm whether the request was saved. Close this form and check the adjustment list before submitting another request.");
            } else {
                setError(requestError.response?.data?.message || "Could not request the stock adjustment.");
            }
            setSaving(false);
            return;
        }
        setSaving(false);
        onRequested();
    };

    return (
        <div className="inventory-modal-backdrop" onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
        }}>
            <section className="inventory-modal" role="dialog" aria-modal="true" aria-labelledby="request-adjustment-title">
                <header className="inventory-modal-header">
                    <div>
                        <span className="repair-eyebrow">SPARE-PART INVENTORY</span>
                        <h2 id="request-adjustment-title">Request Stock Adjustment</h2>
                        <p>Submit a stock correction for manager review.</p>
                    </div>
                    <button type="button" className="repair-modal-close" onClick={closeDialog} disabled={saving} aria-label="Close dialog">×</button>
                </header>

                <form onSubmit={submitRequest}>
                    <div className="inventory-modal-content inventory-adjustment-form">
                        <div className="inventory-part-summary">
                            <strong>{part.name}</strong>
                            <span>{part.partCode}</span>
                            <small>Available quantity: <b>{part.availableQuantity}</b></small>
                        </div>

                        <div className="inventory-notice inventory-notice--info">
                            This request will remain pending until a manager reviews it. Submitting it does not change stock.
                        </div>
                        {error && <div className="repair-alert" role="alert">{error}</div>}

                        <label className="repair-field">
                            <span>Adjustment direction <i>*</i></span>
                            <select required value={direction} disabled={saving || needsCheck} onChange={(event) => setDirection(event.target.value)}>
                                <option value="IN">Increase stock</option>
                                <option value="OUT">Decrease stock</option>
                            </select>
                        </label>

                        <label className="repair-field">
                            <span>Adjustment quantity <i>*</i></span>
                            <input required type="number" min="1" step="1" value={quantity} disabled={saving || needsCheck} onChange={(event) => setQuantity(event.target.value)} />
                            <small>Enter the amount to add or subtract.</small>
                        </label>

                        <label className="repair-field">
                            <span>Reason for adjustment <i>*</i></span>
                            <textarea required rows={4} maxLength={1000} value={reason} disabled={saving || needsCheck} onChange={(event) => setReason(event.target.value)} />
                            <small>Explain why the recorded stock needs correction. Maximum 1000 characters.</small>
                        </label>
                    </div>
                    <footer className="inventory-modal-footer">
                        <button type="button" className="repair-secondary-btn" onClick={closeDialog} disabled={saving}>{needsCheck ? "Close" : "Cancel"}</button>
                        <button type="submit" className="repair-primary-btn" disabled={saving || needsCheck}>{saving ? "Submitting…" : "Submit Request"}</button>
                    </footer>
                </form>
            </section>
        </div>
    );
}
