import { useState } from "react";

import {
    formatPurchaseDate,
    purchaseErrorMessage,
    purchaseStatusLabel,
} from "../utils/purchaseOrderUtils";

function Notice({ type = "info", children }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            {children}
        </div>
    );
}

export default function ResolvePurchaseEmailDialog({
    api,
    order,
    attempt,
    onClose,
    onResolved,
}) {
    const [outcome, setOutcome] = useState("");
    const [note, setNote] = useState("");
    const [checkedEvidence, setCheckedEvidence] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        if (
            !["SENT", "FAILED"].includes(outcome) ||
            !checkedEvidence
        ) {
            setError(
                "Choose a verified outcome and confirm that you checked the evidence."
            );
            return;
        }

        const resolutionNote = note.trim();

        if (!resolutionNote || resolutionNote.length > 1000) {
            setError(
                "Describe the evidence checked in up to 1,000 characters."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.resolveOrderEmail(
                order._id,
                attempt._id,
                {
                    outcome,
                    resolutionNote,
                }
            );
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setNeedsCheck(true);
                setError(
                    `${purchaseErrorMessage(requestError)} Close this dialog and refresh the order and email history before continuing.`
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onResolved(result);
    };

    const disabled = saving || needsCheck;

    return (
        <div className="purchase-modal-backdrop">
            <section
                className="purchase-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="resolve-email-title"
            >
                <header className="purchase-dialog-header">
                    <div>
                        <div className="purchase-eyebrow">Email reconciliation</div>
                        <h2 id="resolve-email-title">Resolve Uncertain Email</h2>
                        <p>Record a verified outcome for this email attempt.</p>
                    </div>
                    <button
                        type="button"
                        className="purchase-dialog-close"
                        onClick={onClose}
                        disabled={saving}
                        aria-label="Close dialog"
                    >
                        ×
                    </button>
                </header>

                <form className="purchase-form" onSubmit={handleSubmit}>
                    <div className="purchase-dialog-content">
                        {error && <Notice type="error">{error}</Notice>}

                        <div className="purchase-detail-card">
                            <h3>Email attempt details</h3>
                            <dl className="purchase-detail-list">
                                <div>
                                    <dt>Order</dt>
                                    <dd>{order.orderNumber}</dd>
                                </div>
                                <div>
                                    <dt>Attempt ID</dt>
                                    <dd>{attempt._id}</dd>
                                </div>
                                <div>
                                    <dt>Started</dt>
                                    <dd>{formatPurchaseDate(attempt.createdAt)}</dd>
                                </div>
                                <div>
                                    <dt>Original status</dt>
                                    <dd>{purchaseStatusLabel(attempt.status)}</dd>
                                </div>
                                <div>
                                    <dt>Recipient</dt>
                                    <dd>{attempt.recipient}</dd>
                                </div>
                                <div>
                                    <dt>Provider message ID</dt>
                                    <dd>{attempt.providerMessageId || "Unavailable"}</dd>
                                </div>
                            </dl>
                        </div>

                        <Notice type="warning">
                            Check Resend activity, the matching received message, or
                            provider support evidence before resolving this attempt.
                            An empty inbox alone does not prove that Resend rejected it.
                        </Notice>

                        {attempt.status === "SENDING" && (
                            <Notice type="info">
                                An interrupted sending attempt can be resolved only
                                after at least five minutes.
                            </Notice>
                        )}

                        <div className="purchase-field">
                            <label htmlFor="resolve-email-outcome">
                                Verified outcome *
                            </label>
                            <select
                                id="resolve-email-outcome"
                                required
                                value={outcome}
                                disabled={disabled}
                                onChange={(event) => setOutcome(event.target.value)}
                            >
                                <option value="">Choose verified outcome</option>
                                <option value="SENT">
                                    Confirmed accepted by Resend
                                </option>
                                <option value="FAILED">
                                    Confirmed not accepted; retry allowed
                                </option>
                            </select>
                        </div>

                        <div className="purchase-field">
                            <label htmlFor="resolve-email-note">
                                Evidence and resolution notes *
                            </label>
                            <textarea
                                id="resolve-email-note"
                                required
                                maxLength={1000}
                                rows={4}
                                value={note}
                                disabled={disabled}
                                onChange={(event) => setNote(event.target.value)}
                            />
                            <small>
                                Explain which evidence supports the selected outcome.
                            </small>
                        </div>

                        <label className="purchase-checkbox">
                            <input
                                type="checkbox"
                                checked={checkedEvidence}
                                disabled={disabled}
                                onChange={(event) =>
                                    setCheckedEvidence(event.target.checked)
                                }
                            />
                            <span>
                                I checked evidence matching this order and email attempt.
                            </span>
                        </label>

                        <p className="purchase-muted">
                            Saving records your name and explanation. It does not send
                            another email or change stock.
                        </p>
                    </div>

                    <footer className="purchase-dialog-footer">
                        <button
                            type="button"
                            className="purchase-secondary-btn"
                            disabled={saving}
                            onClick={onClose}
                        >
                            {needsCheck ? "Close" : "Cancel"}
                        </button>
                        <button
                            type="submit"
                            className="purchase-primary-btn"
                            disabled={
                                disabled ||
                                !outcome ||
                                !note.trim() ||
                                !checkedEvidence
                            }
                        >
                            {saving ? "Saving..." : "Save Resolution"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}