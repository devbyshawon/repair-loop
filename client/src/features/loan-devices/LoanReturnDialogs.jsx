import { useState } from "react";

function errorMessage(error) {
    return (
        error.response?.data?.message ||
        error.message ||
        "Unable to complete the request."
    );
}

function accessorySignature(items) {
    return JSON.stringify(
        items.map((item) => item.trim().toLowerCase()).sort()
    );
}

export function LoanReceiptDialog({ agreement, onConfirm, onClose }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    async function handleConfirm() {
        if (saving) return;

        setSaving(true);
        setError("");

        try {
            await onConfirm();
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setSaving(false);
        }
    }

    return (
        <div
            className="repair-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) {
                    onClose();
                }
            }}
        >
            <section
                className="repair-modal f4-return-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f4-receipt-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">LOAN RETURN</p>
                        <h2 id="f4-receipt-title">
                            Receive return at centre
                        </h2>
                        <p>
                            {agreement.device?.name || "Loan device"}
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-modal-close"
                        aria-label="Close dialog"
                        disabled={saving}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </header>

                <div className="repair-modal-content">
                    <div className="f4-record-note">
                        <span>Borrower</span>
                        <p>
                            {agreement.request?.contactName ||
                                agreement.customer?.fullName}
                        </p>
                    </div>

                    <div className="repair-alert f4-alert-info">
                        Confirm only after the device has physically arrived
                        at the centre. The receipt time will be recorded now.
                        The device stays unavailable until its return
                        inspection is accepted.
                    </div>

                    {error && (
                        <div
                            className="repair-alert f4-alert-error"
                            role="alert"
                        >
                            {error}
                        </div>
                    )}
                </div>

                <footer className="repair-modal-footer">
                    <button
                        type="button"
                        className="repair-secondary-btn"
                        disabled={saving}
                        onClick={onClose}
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        className="repair-primary-btn"
                        disabled={saving}
                        onClick={handleConfirm}
                    >
                        {saving ? "Saving..." : "Confirm receipt"}
                    </button>
                </footer>
            </section>
        </div>
    );
}

export function LoanInspectionDialog({ agreement, onConfirm, onClose }) {
    const previous =
        agreement.returnCondition ||
        agreement.handoverCondition ||
        agreement.device ||
        {};

    const [accepted, setAccepted] = useState(false);
    const [condition, setCondition] = useState(
        previous.condition || "Good"
    );
    const [notes, setNotes] = useState(previous.notes || "");
    const [accessories, setAccessories] = useState(
        (previous.accessories || []).join("\n")
    );
    const [discrepancies, setDiscrepancies] = useState(
        agreement.discrepancies || ""
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const handover = agreement.handoverCondition;

    const items = accessories
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean);

    const hasDifferences = Boolean(
        handover &&
        (
            handover.condition !== condition ||
            accessorySignature(handover.accessories || []) !==
                accessorySignature(items)
        )
    );

    async function handleSubmit(event) {
        event.preventDefault();

        if (saving) return;

        if (
            notes.trim().length > 2000 ||
            discrepancies.trim().length > 2000
        ) {
            setError(
                "Condition and discrepancy notes must each contain no more than 2000 characters."
            );
            return;
        }

        if (
            items.length > 50 ||
            items.some((item) => item.length > 100)
        ) {
            setError(
                "Enter at most 50 accessories, with no more than 100 characters per item."
            );
            return;
        }

        if ((!accepted || hasDifferences) && !discrepancies.trim()) {
            setError(
                "Record the discrepancies or explain why the return is not accepted."
            );
            return;
        }

        setError("");
        setSaving(true);

        try {
            await onConfirm({
                accepted,
                returnCondition: {
                    condition,
                    notes: notes.trim(),
                    accessories: items,
                },
                discrepancies: discrepancies.trim(),
            });
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setSaving(false);
        }
    }

    return (
        <div
            className="repair-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) {
                    onClose();
                }
            }}
        >
            <section
                className="repair-modal f4-inspection-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f4-inspection-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">LOAN RETURN</p>
                        <h2 id="f4-inspection-title">
                            Inspect returned device
                        </h2>
                        <p>
                            {agreement.device?.name || "Loan device"}
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-modal-close"
                        aria-label="Close dialog"
                        disabled={saving}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </header>

                <form onSubmit={handleSubmit}>
                    <div className="repair-modal-content">
                        {handover && (
                            <div className="repair-alert f4-alert-info">
                                <strong>Original handover condition:</strong>{" "}
                                {handover.condition}.
                                <br />
                                <strong>Accessories:</strong>{" "}
                                {handover.accessories?.join(", ") ||
                                    "None recorded"}
                            </div>
                        )}

                        {error && (
                            <div
                                className="repair-alert f4-alert-error"
                                role="alert"
                            >
                                {error}
                            </div>
                        )}

                        <div className="repair-form-grid">
                            <label className="repair-field f4-field-full">
                                <span>Inspection decision *</span>
                                <select
                                    value={accepted ? "accept" : "hold"}
                                    onChange={(event) =>
                                        setAccepted(
                                            event.target.value === "accept"
                                        )
                                    }
                                    disabled={saving}
                                >
                                    <option value="hold">
                                        Keep awaiting inspection
                                    </option>
                                    <option value="accept">
                                        Accept return and restore availability
                                    </option>
                                </select>
                            </label>

                            {accepted && (
                                <div className="repair-alert f4-alert-warning f4-field-full">
                                    Accepting closes this loan and makes the
                                    device available for another loan.
                                </div>
                            )}

                            <label className="repair-field f4-field-full">
                                <span>Returned condition *</span>
                                <select
                                    value={condition}
                                    onChange={(event) =>
                                        setCondition(event.target.value)
                                    }
                                    disabled={saving}
                                >
                                    {["Excellent", "Good", "Fair"].map(
                                        (value) => (
                                            <option
                                                key={value}
                                                value={value}
                                            >
                                                {value}
                                            </option>
                                        )
                                    )}
                                </select>
                            </label>

                            <label className="repair-field f4-field-full">
                                <span>Return condition notes</span>
                                <textarea
                                    rows={3}
                                    value={notes}
                                    maxLength={2000}
                                    onChange={(event) =>
                                        setNotes(event.target.value)
                                    }
                                    disabled={saving}
                                />
                                <small>Maximum 2000 characters.</small>
                            </label>

                            <label className="repair-field f4-field-full">
                                <span>Accessories returned</span>
                                <textarea
                                    rows={3}
                                    value={accessories}
                                    onChange={(event) =>
                                        setAccessories(event.target.value)
                                    }
                                    disabled={saving}
                                />
                                <small>
                                    Enter one returned accessory per line.
                                    Maximum 50 items; 100 characters per item.
                                </small>
                            </label>

                            <label className="repair-field f4-field-full">
                                <span>
                                    Discrepancies / reason for not accepting
                                    {(!accepted || hasDifferences) && " *"}
                                </span>
                                <textarea
                                    rows={3}
                                    value={discrepancies}
                                    maxLength={2000}
                                    onChange={(event) =>
                                        setDiscrepancies(event.target.value)
                                    }
                                    disabled={saving}
                                    required={!accepted || hasDifferences}
                                />
                                <small>
                                    Required if not accepted or if condition
                                    or accessories differ from handover.
                                    Maximum 2000 characters.
                                </small>
                            </label>
                        </div>
                    </div>

                    <footer className="repair-modal-footer">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            onClick={onClose}
                            disabled={saving}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            className="repair-primary-btn"
                            disabled={saving}
                        >
                            {saving
                                ? "Saving..."
                                : accepted
                                  ? "Accept return"
                                  : "Save inspection"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}