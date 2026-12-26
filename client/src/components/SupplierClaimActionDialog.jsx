import { useEffect, useRef, useState } from "react";

import {
    claimErrorMessage,
    claimOutcomeUncertain,
    formatClaimMoney,
} from "../utils/supplierClaimUtils";

const actionTitles = {
    submit: "Record Claim Submission",
    response: "Record Supplier Response",
    decision: "Review Supplier Claim",
    return: "Record Defective-Part Return",
    replacement: "Record Replacement Delivery",
    credit: "Record Supplier Credit",
    close: "Close Supplier Claim",
};

const settlementActions = ["return", "replacement", "credit"];

const moneyToMinor = (value) => {
    const text = value.trim();

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [whole, fraction = ""] = text.split(".");
    const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

    return Number.isSafeInteger(amount) ? amount : null;
};

export default function SupplierClaimActionDialog({
    api,
    claimId,
    action,
    onClose,
    onCompleted,
}) {
    const [claim, setClaim] = useState(null);
    const [permissions, setPermissions] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");

    const [note, setNote] = useState("");
    const [decision, setDecision] = useState("APPROVED");
    const [approvedResolution, setApprovedResolution] =
        useState("REPLACEMENT");
    const [returnRequired, setReturnRequired] = useState(false);
    const [quantity, setQuantity] = useState("1");
    const [externalReference, setExternalReference] = useState("");
    const [occurredAt, setOccurredAt] = useState("");
    const [creditAmount, setCreditAmount] = useState("");

    const [operationKey] = useState(() => crypto.randomUUID());
    const submitting = useRef(false);

    useEffect(() => {
        let active = true;

        Promise.all([api.getClaim(claimId), api.getSession()])
            .then(([claimResult, sessionResult]) => {
                if (!active) return;

                setClaim(claimResult.data);
                setPermissions(sessionResult.permissions);
                setApprovedResolution(claimResult.data.requestedResolution);
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, claimId]);

    const isSettlement = settlementActions.includes(action);

    const resolvedQuantity =
        (claim?.replacementQuantity || 0) +
        (claim?.creditedQuantity || 0);

    const remainingQuantity = claim
        ? Math.max(0, claim.quantity - resolvedQuantity)
        : 0;

    const returnAllowance = claim
        ? Math.max(0, claim.quantity - (claim.returnedQuantity || 0))
        : 0;

    const settlementAllowance = claim?.returnRequired
        ? Math.max(
              0,
              (claim.returnedQuantity || 0) - resolvedQuantity
          )
        : remainingQuantity;

    const maximumQuantity =
        action === "return"
            ? returnAllowance
            : Math.min(remainingQuantity, settlementAllowance);

    const numericQuantity = Number(quantity);

    const validQuantity =
        /^[1-9]\d*$/.test(quantity) &&
        Number.isSafeInteger(numericQuantity) &&
        numericQuantity <= maximumQuantity;

    const occurredDate = occurredAt ? new Date(occurredAt) : null;
    const occurredTime = occurredDate?.getTime();

    const decisionTime = claim?.decidedAt
        ? new Date(claim.decidedAt).getTime()
        : null;

    const validDate =
        Number.isFinite(occurredTime) &&
        Number.isFinite(decisionTime) &&
        occurredTime >= decisionTime;

    const amountMinor = moneyToMinor(creditAmount);
    const maximumCredit =
        numericQuantity * (claim?.unitCostMinor || 0);

    const validCredit =
        amountMinor !== null &&
        Number.isSafeInteger(maximumCredit) &&
        amountMinor <= maximumCredit;

    const validNote =
        note.trim().length > 0 && note.trim().length <= 2000;

    const canManage = permissions?.canManageClaims === true;
    const canReview = permissions?.canReviewClaims === true;

    let permitted = false;

    if (claim) {
        if (action === "submit") {
            permitted = canManage && claim.status === "OPEN";
        } else if (action === "response") {
            permitted = canManage && claim.status === "SUBMITTED";
        } else if (action === "decision") {
            permitted =
                canReview &&
                claim.status === "SUBMITTED" &&
                Boolean(claim.supplierResponse?.trim());
        } else if (action === "return") {
            permitted =
                canManage &&
                claim.status === "APPROVED" &&
                returnAllowance > 0;
        } else if (action === "replacement") {
            permitted =
                canManage &&
                claim.status === "APPROVED" &&
                claim.approvedResolution === "REPLACEMENT" &&
                maximumQuantity > 0;
        } else if (action === "credit") {
            permitted =
                canReview &&
                claim.status === "APPROVED" &&
                claim.approvedResolution === "CREDIT" &&
                maximumQuantity > 0;
        } else if (action === "close") {
            const fullySettled =
                (claim.approvedResolution === "REPLACEMENT" &&
                    claim.replacementQuantity === claim.quantity &&
                    (claim.creditedQuantity || 0) === 0) ||
                (claim.approvedResolution === "CREDIT" &&
                    claim.creditedQuantity === claim.quantity &&
                    (claim.replacementQuantity || 0) === 0);

            const returnsComplete =
                !claim.returnRequired ||
                claim.returnedQuantity === claim.quantity;

            permitted =
                canReview &&
                (claim.status === "REJECTED" ||
                    (claim.status === "APPROVED" &&
                        fullySettled &&
                        returnsComplete));
        }
    }

    const validSettlement =
        !isSettlement ||
        (validQuantity &&
            validDate &&
            externalReference.trim().length > 0 &&
            externalReference.trim().length <= 100 &&
            (action !== "credit" || validCredit));

    const valid = permitted && validNote && validSettlement;
    const disabled = saving || locked;

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (!valid || disabled || submitting.current) return;

        if (isSettlement && occurredTime > Date.now()) {
            setError("The settlement date cannot be in the future.");
            return;
        }

        submitting.current = true;
        setSaving(true);
        setError("");

        const body = {
            note: note.trim(),
            operationKey,
        };

        if (action === "decision") {
            body.decision = decision;

            if (decision === "APPROVED") {
                body.approvedResolution = approvedResolution;
                body.returnRequired = returnRequired;
            }
        }

        if (isSettlement) {
            body.quantity = numericQuantity;
            body.externalReference = externalReference.trim();
            body.occurredAt = occurredDate.toISOString();

            if (action === "credit") {
                body.amountMinor = amountMinor;
            }
        }

        try {
            const methods = {
                submit: api.submitClaim,
                response: api.recordResponse,
                decision: api.decideClaim,
                return: api.recordReturn,
                replacement: api.recordReplacement,
                credit: api.recordCredit,
                close: api.closeClaim,
            };

            const result = await methods[action](claimId, body);
            onCompleted(result);
        } catch (requestError) {
            setError(claimErrorMessage(requestError));

            if (claimOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            submitting.current = false;
            setSaving(false);
        }
    };

    const renderAlert = (message, type = "info") => (
        <div className={`warranty-alert warranty-alert-${type === "warning" ? "info" : type}`} role="status">
            {message}
        </div>
    );

    return (
        <div
            className="warranty-action-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) {
                    onClose();
                }
            }}
        >
            <section
                className="warranty-action-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="supplier-claim-action-title"
            >
                <header className="warranty-modal-header">
                    <div>
                        <p className="warranty-modal-eyebrow">Supplier Claims</p>
                        <h2 id="supplier-claim-action-title">
                            {actionTitles[action] || "Supplier Claim Action"}
                        </h2>
                    </div>

                    <button
                        type="button"
                        className="warranty-modal-close"
                        onClick={onClose}
                        disabled={saving}
                        aria-label="Close dialog"
                    >
                        ×
                    </button>
                </header>

                <form className="warranty-modal-form" onSubmit={handleSubmit}>
                    <div className="warranty-modal-section">
                        {error && renderAlert(error, "error")}

                        {locked &&
                            renderAlert(
                                "Close this dialog and refresh the claim and its history before trying again.",
                                "warning"
                            )}

                        {loading ? (
                            <div className="warranty-loading">
                                Loading claim information...
                            </div>
                        ) : (
                            <>
                                {claim && (
                                    <div className="warranty-information-box">
                                        <span className="warranty-modal-eyebrow">
                                            Claim reference
                                        </span>
                                        <strong>{claim.claimNumber}</strong>
                                        <p>
                                            Supplier: {claim.supplierName}
                                        </p>
                                    </div>
                                )}

                                {!permitted &&
                                    renderAlert(
                                        "This action is unavailable for your role or the current claim state. Required settlements and returns must be completed before an approved claim can close.",
                                        "warning"
                                    )}

                                {action === "submit" &&
                                    renderAlert(
                                        "This records a demonstration submission. No supplier email or external request is sent."
                                    )}

                                {action === "response" &&
                                    renderAlert(
                                        "Enter the sample supplier response. Earlier responses remain in the claim history."
                                    )}

                                {action === "decision" && (
                                    <section className="warranty-request-form">
                                        <h3>
                                            Supplier response and decision
                                        </h3>

                                        {claim?.supplierResponse && (
                                            <div className="warranty-information-box">
                                                <strong>
                                                    Latest supplier response
                                                </strong>
                                                <p className="warranty-pre-wrap">
                                                    {claim.supplierResponse}
                                                </p>
                                            </div>
                                        )}

                                        <div className="warranty-form-grid">
                                            <label className="warranty-field">
                                                <span>Decision</span>
                                                <select
                                                    value={decision}
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        setDecision(event.target.value)
                                                    }
                                                >
                                                    <option value="APPROVED">
                                                        Approve
                                                    </option>
                                                    <option value="REJECTED">
                                                        Reject
                                                    </option>
                                                </select>
                                            </label>

                                            {decision === "APPROVED" && (
                                                <>
                                                    <label className="warranty-field">
                                                        <span>
                                                            Approved resolution
                                                        </span>
                                                        <select
                                                            value={approvedResolution}
                                                            disabled={disabled}
                                                            onChange={(event) =>
                                                                setApprovedResolution(
                                                                    event.target.value
                                                                )
                                                            }
                                                        >
                                                            <option value="REPLACEMENT">
                                                                Replacement
                                                            </option>
                                                            <option value="CREDIT">
                                                                Supplier credit
                                                            </option>
                                                        </select>
                                                    </label>

                                                    <label className="warranty-field warranty-field-full">
                                                        <span className="warranty-checkbox">
                                                            <input
                                                                type="checkbox"
                                                                checked={returnRequired}
                                                                disabled={disabled}
                                                                onChange={(event) =>
                                                                    setReturnRequired(
                                                                        event.target.checked
                                                                    )
                                                                }
                                                            />
                                                            Defective items must be returned before settlement
                                                        </span>
                                                    </label>
                                                </>
                                            )}
                                        </div>
                                    </section>
                                )}

                                {action === "return" &&
                                    renderAlert(
                                        "Recording the physical return does not subtract usable stock again."
                                    )}

                                {action === "replacement" &&
                                    renderAlert(
                                        `Saving adds the replacement quantity to usable stock.${
                                            claim?.origin === "DAMAGED_ON_ARRIVAL"
                                                ? " It also fulfils that quantity on the purchase order."
                                                : " It does not increase the purchase order's accepted quantity again."
                                        }`,
                                        "warning"
                                    )}

                                {action === "credit" &&
                                    renderAlert(
                                        `This records a supplier credit. It does not process a payment.${
                                            claim?.origin === "DAMAGED_ON_ARRIVAL"
                                                ? " It also cancels the corresponding outstanding purchase quantity."
                                                : ""
                                        }`
                                    )}

                                {action === "close" &&
                                    renderAlert(
                                        "Closing records the final outcome and prevents further claim actions."
                                    )}

                                {isSettlement && (
                                    <section className="warranty-request-form">
                                        <h3>
                                            Settlement information
                                        </h3>

                                        <div className="warranty-form-grid">
                                            <label className="warranty-field">
                                                <span>Quantity</span>
                                                <input
                                                    required
                                                    type="number"
                                                    min="1"
                                                    max={maximumQuantity}
                                                    step="1"
                                                    value={quantity}
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        setQuantity(event.target.value)
                                                    }
                                                />
                                                <small>
                                                    Available for this action: {maximumQuantity}.
                                                </small>
                                            </label>

                                            <label className="warranty-field">
                                                <span>
                                                    Return, delivery or credit reference
                                                </span>
                                                <input
                                                    required
                                                    type="text"
                                                    maxLength={100}
                                                    value={externalReference}
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        setExternalReference(
                                                            event.target.value
                                                        )
                                                    }
                                                />
                                            </label>

                                            <label className="warranty-field warranty-field-full">
                                                <span>Occurred at</span>
                                                <input
                                                    required
                                                    type="datetime-local"
                                                    value={occurredAt}
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        setOccurredAt(event.target.value)
                                                    }
                                                />
                                                <small>
                                                    Use your computer's local time. The date must be after approval and cannot be in the future.
                                                </small>
                                            </label>

                                            {action === "credit" && (
                                                <label className="warranty-field warranty-field-full">
                                                    <span>
                                                        Total credit amount (BDT)
                                                    </span>
                                                    <input
                                                        required
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={creditAmount}
                                                        disabled={disabled}
                                                        onChange={(event) =>
                                                            setCreditAmount(
                                                                event.target.value
                                                            )
                                                        }
                                                    />
                                                    <small>
                                                        Maximum for this quantity:{" "}
                                                        {formatClaimMoney(
                                                            Number.isSafeInteger(maximumCredit)
                                                                ? maximumCredit
                                                                : 0
                                                        )}
                                                        . Enter up to two decimal places.
                                                    </small>
                                                </label>
                                            )}
                                        </div>
                                    </section>
                                )}

                                <section className="warranty-request-form">
                                    <h3>
                                        {action === "response"
                                            ? "Supplier response"
                                            : "Notes and reason"}
                                    </h3>

                                    <label className="warranty-field">
                                        <span>
                                            {action === "response"
                                                ? "Supplier response"
                                                : "Notes / reason"}
                                        </span>
                                        <textarea
                                            required
                                            rows={4}
                                            maxLength={2000}
                                            value={note}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                setNote(event.target.value)
                                            }
                                        />
                                    </label>
                                </section>
                            </>
                        )}
                    </div>

                    <footer className="warranty-modal-actions">
                        <button
                            type="button"
                            className="warranty-secondary-button"
                            onClick={onClose}
                            disabled={saving}
                        >
                            Close
                        </button>

                        <button
                            type="submit"
                            className="warranty-primary-action"
                            disabled={loading || disabled || !valid}
                        >
                            {saving ? "Saving..." : "Save"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}