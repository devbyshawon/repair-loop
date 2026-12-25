
import { useEffect, useRef, useState } from "react";

import {
    formatReplenishmentDate,
    loadReplenishmentParts,
    parseReplenishmentQuantity,
    replenishmentError,
    replenishmentOutcomeUncertain,
} from "../utils/replenishmentUtils";

export default function CreateReplenishmentPlanDialog({
    api,
    onClose,
    onCreated,
}) {
    const [parts, setParts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [allowed, setAllowed] = useState(false);
    const [selectedPart, setSelectedPart] = useState("");
    const [targets, setTargets] = useState([]);
    const [snapshot, setSnapshot] = useState(null);
    const [quantities, setQuantities] = useState({});
    const [reasons, setReasons] = useState({});
    const [title, setTitle] = useState("");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());

    const inFlight = useRef(false);

    useEffect(() => {
        let active = true;

        Promise.all([
            loadReplenishmentParts(api),
            api.getSession(),
        ])
            .then(([loadedParts, session]) => {
                if (!active) return;

                setParts(loadedParts);
                setAllowed(
                    session.permissions?.canCreatePlans === true
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(replenishmentError(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api]);

    const disabled = loading || busy || locked || !allowed;

    const invalidateSuggestions = () => {
        setSnapshot(null);
        setQuantities({});
        setReasons({});
        setError("");
    };

    const addPart = () => {
        const part = parts.find(
            (item) => item._id === selectedPart
        );

        if (
            !part ||
            targets.length >= 100 ||
            targets.some((item) => item.partId === part._id)
        ) {
            return;
        }

        setTargets((current) => [
            ...current,
            {
                partId: part._id,
                partName: part.name,
                partCode: part.partCode,
                targetLevel: String(part.reorderLevel),
            },
        ]);

        setSelectedPart("");
        invalidateSuggestions();
    };

    const changeTarget = (partId, value) => {
        setTargets((current) =>
            current.map((item) =>
                item.partId === partId
                    ? { ...item, targetLevel: value }
                    : item
            )
        );

        invalidateSuggestions();
    };

    const removePart = (partId) => {
        setTargets((current) =>
            current.filter((item) => item.partId !== partId)
        );

        invalidateSuggestions();
    };

    const validTargets =
        targets.length > 0 &&
        targets.every(
            (item) =>
                parseReplenishmentQuantity(item.targetLevel) !== null
        );

    const calculate = async () => {
        if (inFlight.current || disabled || !validTargets) return;

        inFlight.current = true;
        setBusy(true);
        setError("");
        setSnapshot(null);

        try {
            const result = await api.getSuggestions(
                targets.map((item) => ({
                    partId: item.partId,
                    targetLevel:
                        parseReplenishmentQuantity(item.targetLevel),
                }))
            );

            setSnapshot(result);

            setQuantities(
                Object.fromEntries(
                    result.items.map((item) => [
                        item.partId,
                        String(item.suggestedQuantity),
                    ])
                )
            );

            setReasons({});
        } catch (requestError) {
            setError(replenishmentError(requestError));
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const validItems =
        snapshot?.items?.length > 0 &&
        snapshot.items.every((item) => {
            const quantity = parseReplenishmentQuantity(
                quantities[item.partId] ?? ""
            );

            return (
                quantity !== null &&
                (
                    quantity === item.suggestedQuantity ||
                    Boolean(reasons[item.partId]?.trim())
                )
            );
        }) &&
        snapshot.items.some(
            (item) =>
                parseReplenishmentQuantity(
                    quantities[item.partId] ?? ""
                ) > 0
        );

    const save = async () => {
        if (
            inFlight.current ||
            disabled ||
            !title.trim() ||
            !validItems
        ) {
            return;
        }

        inFlight.current = true;
        setBusy(true);
        setError("");

        try {
            const result = await api.createPlan({
                title: title.trim(),
                note: note.trim(),
                operationKey,
                items: snapshot.items.map((item) => ({
                    partId: item.partId,
                    targetLevel: item.targetLevel,
                    plannedQuantity: parseReplenishmentQuantity(
                        quantities[item.partId]
                    ),
                    adjustmentReason:
                        reasons[item.partId]?.trim() || "",
                })),
            });

            onCreated(result.data);
        } catch (requestError) {
            setError(replenishmentError(requestError));

            if (replenishmentOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const handleClose = () => {
        if (!busy) onClose();
    };

    const handleBackdropClick = (event) => {
        if (event.target === event.currentTarget) {
            handleClose();
        }
    };

    return (
        <div
            className="replenishment-modal-backdrop"
            onMouseDown={handleBackdropClick}
        >
            <section
                className="replenishment-modal replenishment-create-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="replenishment-create-title"
                aria-describedby="replenishment-create-description"
            >
                <header className="replenishment-modal-header">
                    <div className="replenishment-modal-heading">
                        <div>
                            <span className="replenishment-eyebrow">
                                INVENTORY MANAGEMENT
                            </span>

                            <h2 id="replenishment-create-title">
                                Create Restocking Plan
                            </h2>

                            <p id="replenishment-create-description">
                                Prepare a replenishment plan based on
                                inventory levels and recent repair usage.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="replenishment-modal-close"
                        aria-label="Close dialog"
                        disabled={busy}
                        onClick={handleClose}
                    >
                        <svg
                            viewBox="0 0 24 24"
                            width="20"
                            height="20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            aria-hidden="true"
                        >
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                        </svg>
                    </button>
                </header>

                <div className="replenishment-modal-body">
                    <div className="replenishment-form-content">

                        <div className="replenishment-alert replenishment-alert-info">
                            <div className="replenishment-alert-content">
                                <strong>About restocking plans</strong>
                                <p>
                                    Review recent repair usage and enter
                                    target stock levels before calculating
                                    suggestions. Creating a plan does not
                                    change inventory stock or place
                                    purchase orders.
                                </p>
                            </div>
                        </div>

                        {error && (
                            <div
                                className="replenishment-alert replenishment-alert-error"
                                role="alert"
                            >
                                <div className="replenishment-alert-content">
                                    <strong>Request unsuccessful</strong>
                                    <p>{error}</p>
                                </div>
                            </div>
                        )}

                        {locked && (
                            <div
                                className="replenishment-alert replenishment-alert-warning"
                                role="alert"
                            >
                                <div className="replenishment-alert-content">
                                    <strong>Submission outcome uncertain</strong>
                                    <p>
                                        Close this dialog and refresh the
                                        plan list before trying again.
                                        Check whether this plan was already
                                        created.
                                    </p>
                                </div>
                            </div>
                        )}

                        {loading && (
                            <div className="replenishment-loading">
                                <span className="replenishment-spinner" />
                                <span>
                                    Loading inventory parts...
                                </span>
                            </div>
                        )}

                        {!loading && !allowed && (
                            <div
                                className="replenishment-alert replenishment-alert-warning"
                                role="alert"
                            >
                                <div className="replenishment-alert-content">
                                    <strong>Permission required</strong>
                                    <p>
                                        Your account cannot prepare
                                        restocking plans.
                                    </p>
                                </div>
                            </div>
                        )}

                        <section className="replenishment-form-section">
                            <div className="replenishment-section-heading">
                                <div>
                                    <h3>Plan Information</h3>
                                    <p>
                                        Provide a title and optional
                                        notes for this restocking plan.
                                    </p>
                                </div>
                            </div>

                            <div className="replenishment-form-grid">
                                <div className="replenishment-field replenishment-field-full">
                                    <label htmlFor="replenishment-plan-title">
                                        Plan Title
                                        <span className="replenishment-required">
                                            *
                                        </span>
                                    </label>

                                    <input
                                        id="replenishment-plan-title"
                                        type="text"
                                        className="replenishment-input"
                                        placeholder="Enter a plan title"
                                        value={title}
                                        maxLength={150}
                                        disabled={disabled}
                                        onChange={(event) =>
                                            setTitle(event.target.value)
                                        }
                                    />
                                </div>

                                <div className="replenishment-field replenishment-field-full">
                                    <label htmlFor="replenishment-plan-note">
                                        Plan Notes
                                    </label>

                                    <textarea
                                        id="replenishment-plan-note"
                                        className="replenishment-textarea"
                                        placeholder="Add any additional information about this plan..."
                                        rows={3}
                                        maxLength={1000}
                                        value={note}
                                        disabled={disabled}
                                        onChange={(event) =>
                                            setNote(event.target.value)
                                        }
                                    />

                                    <span className="replenishment-field-hint">
                                        Maximum 1,000 characters.
                                    </span>
                                </div>
                            </div>
                        </section>

                        <section className="replenishment-form-section">
                            <div className="replenishment-section-heading">
                                <div>
                                    <h3>Select Inventory Parts</h3>
                                    <p>
                                        Add the parts that should be
                                        included in this restocking plan.
                                    </p>
                                </div>

                                <span className="replenishment-count-pill">
                                    {targets.length} / 100 parts
                                </span>
                            </div>

                            <div className="replenishment-add-part-row">
                                <div className="replenishment-field replenishment-add-part-select">
                                    <label htmlFor="replenishment-part-select">
                                        Inventory Part
                                    </label>

                                    <select
                                        id="replenishment-part-select"
                                        className="replenishment-select"
                                        value={selectedPart}
                                        disabled={
                                            disabled ||
                                            targets.length >= 100
                                        }
                                        onChange={(event) =>
                                            setSelectedPart(
                                                event.target.value
                                            )
                                        }
                                    >
                                        <option value="">
                                            Select an inventory part
                                        </option>

                                        {parts
                                            .filter(
                                                (part) =>
                                                    !targets.some(
                                                        (item) =>
                                                            item.partId ===
                                                            part._id
                                                    )
                                            )
                                            .map((part) => (
                                                <option
                                                    key={part._id}
                                                    value={part._id}
                                                >
                                                    {part.name} — {part.partCode}
                                                </option>
                                            ))}
                                    </select>
                                </div>

                                <button
                                    type="button"
                                    className="replenishment-secondary-btn replenishment-add-part-button"
                                    disabled={
                                        disabled || !selectedPart
                                    }
                                    onClick={addPart}
                                >
                                    Add Part
                                </button>
                            </div>

                            {targets.length === 0 ? (
                                <div className="replenishment-empty-state">
                                    <strong>
                                        No inventory parts added
                                    </strong>

                                    <p>
                                        Select an inventory part above
                                        to start building your restocking
                                        plan.
                                    </p>
                                </div>
                            ) : (
                                <div className="replenishment-target-list">
                                    {targets.map((item, index) => (
                                        <article
                                            key={item.partId}
                                            className="replenishment-target-card"
                                        >
                                            <div className="replenishment-target-card-heading">
                                                <div className="replenishment-target-number">
                                                    {String(index + 1).padStart(
                                                        2,
                                                        "0"
                                                    )}
                                                </div>

                                                <div className="replenishment-target-part">
                                                    <strong>
                                                        {item.partName}
                                                    </strong>

                                                    <span>
                                                        Part Code:{" "}
                                                        {item.partCode}
                                                    </span>
                                                </div>

                                                <button
                                                    type="button"
                                                    className="replenishment-remove-button"
                                                    disabled={disabled}
                                                    onClick={() =>
                                                        removePart(
                                                            item.partId
                                                        )
                                                    }
                                                >
                                                    Remove
                                                </button>
                                            </div>

                                            <div className="replenishment-target-card-field">
                                                <div className="replenishment-field">
                                                    <label
                                                        htmlFor={`target-${item.partId}`}
                                                    >
                                                        Target Stock Level
                                                        <span className="replenishment-required">
                                                            *
                                                        </span>
                                                    </label>

                                                    <input
                                                        id={`target-${item.partId}`}
                                                        type="text"
                                                        inputMode="numeric"
                                                        className="replenishment-input"
                                                        value={item.targetLevel}
                                                        disabled={disabled}
                                                        aria-invalid={
                                                            parseReplenishmentQuantity(
                                                                item.targetLevel
                                                            ) === null
                                                        }
                                                        onChange={(event) =>
                                                            changeTarget(
                                                                item.partId,
                                                                event.target.value
                                                            )
                                                        }
                                                    />

                                                    <span className="replenishment-field-hint">
                                                        Enter a whole-number
                                                        target stock quantity.
                                                    </span>
                                                </div>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>

                        <div className="replenishment-calculation-area">
                            <button
                                type="button"
                                className="replenishment-primary-btn replenishment-calculate-button"
                                disabled={
                                    disabled || !validTargets
                                }
                                onClick={calculate}
                            >
                                Calculate Suggestions
                            </button>

                            <p>
                                Suggestions consider recent repair
                                consumption, available stock, and
                                outstanding purchase orders.
                            </p>
                        </div>

                        {snapshot && (
                            <section className="replenishment-form-section replenishment-suggestions-section">
                                <div className="replenishment-section-heading">
                                    <div>
                                        <span className="replenishment-eyebrow">
                                            CALCULATION RESULTS
                                        </span>

                                        <h3>
                                            Restocking Suggestions
                                        </h3>

                                        <p>
                                            Review the calculated
                                            quantities and make
                                            adjustments if necessary.
                                        </p>
                                    </div>

                                    <span className="replenishment-count-pill">
                                        {snapshot.items.length} items
                                    </span>
                                </div>

                                <div className="replenishment-snapshot-period">
                                    <div>
                                        <span>Usage Period</span>

                                        <strong>
                                            {formatReplenishmentDate(
                                                snapshot.usageFrom
                                            )}
                                            {" — "}
                                            {formatReplenishmentDate(
                                                snapshot.snapshotAt
                                            )}
                                        </strong>
                                    </div>

                                    <span className="replenishment-timezone-note">
                                        Bangladesh time
                                    </span>
                                </div>

                                <div className="replenishment-alert replenishment-alert-info">
                                    <div className="replenishment-alert-content">
                                        <strong>
                                            How suggestions are calculated
                                        </strong>

                                        <p>
                                            Suggested quantity = target
                                            stock level − available stock
                                            − already ordered quantity.
                                            Pending purchase orders are
                                            included to help avoid
                                            duplicate purchasing while
                                            approval is pending.
                                        </p>
                                    </div>
                                </div>

                                <div className="replenishment-suggestion-list">
                                    {snapshot.items.map((item) => {
                                        const quantity =
                                            parseReplenishmentQuantity(
                                                quantities[item.partId] ?? ""
                                            );

                                        const changed =
                                            quantity !==
                                            item.suggestedQuantity;

                                        return (
                                            <article
                                                key={item.partId}
                                                className="replenishment-suggestion-card"
                                            >
                                                <div className="replenishment-suggestion-heading">
                                                    <div>
                                                        <h4>
                                                            {item.partName}
                                                        </h4>

                                                        <span>
                                                            Part Code:{" "}
                                                            {item.partCode}
                                                        </span>
                                                    </div>

                                                    <div className="replenishment-suggested-quantity">
                                                        <span>
                                                            Suggested Quantity
                                                        </span>

                                                        <strong>
                                                            {item.suggestedQuantity}
                                                        </strong>
                                                    </div>
                                                </div>

                                                <div className="replenishment-metrics-grid">
                                                    <div className="replenishment-metric">
                                                        <span>
                                                            Available Stock
                                                        </span>
                                                        <strong>
                                                            {item.availableQuantity}
                                                        </strong>
                                                    </div>

                                                    <div className="replenishment-metric">
                                                        <span>
                                                            Target Level
                                                        </span>
                                                        <strong>
                                                            {item.targetLevel}
                                                        </strong>
                                                    </div>

                                                    <div className="replenishment-metric">
                                                        <span>
                                                            Repair Usage (30 Days)
                                                        </span>
                                                        <strong>
                                                            {item.recentConsumption}
                                                        </strong>
                                                    </div>

                                                    <div className="replenishment-metric">
                                                        <span>
                                                            Approved Orders Outstanding
                                                        </span>
                                                        <strong>
                                                            {item.approvedOutstandingQuantity}
                                                        </strong>
                                                    </div>

                                                    <div className="replenishment-metric">
                                                        <span>
                                                            Pending Approval
                                                        </span>
                                                        <strong>
                                                            {item.pendingOutstandingQuantity}
                                                        </strong>
                                                    </div>
                                                </div>

                                                <div className="replenishment-suggestion-inputs">
                                                    <div className="replenishment-field">
                                                        <label
                                                            htmlFor={`quantity-${item.partId}`}
                                                        >
                                                            Planned Quantity
                                                            <span className="replenishment-required">
                                                                *
                                                            </span>
                                                        </label>

                                                        <input
                                                            id={`quantity-${item.partId}`}
                                                            type="text"
                                                            inputMode="numeric"
                                                            className="replenishment-input"
                                                            value={
                                                                quantities[
                                                                    item.partId
                                                                ] ?? ""
                                                            }
                                                            disabled={disabled}
                                                            aria-invalid={
                                                                quantity === null
                                                            }
                                                            onChange={(event) =>
                                                                setQuantities(
                                                                    (current) => ({
                                                                        ...current,
                                                                        [item.partId]:
                                                                            event.target
                                                                                .value,
                                                                    })
                                                                )
                                                            }
                                                        />

                                                        <span className="replenishment-field-hint">
                                                            Adjust the suggested
                                                            quantity if required.
                                                        </span>
                                                    </div>

                                                    <div className="replenishment-field">
                                                        <label
                                                            htmlFor={`reason-${item.partId}`}
                                                        >
                                                            Reason for Changing
                                                            Suggestion
                                                            {changed && (
                                                                <span className="replenishment-required">
                                                                    *
                                                                </span>
                                                            )}
                                                        </label>

                                                        <textarea
                                                            id={`reason-${item.partId}`}
                                                            className="replenishment-textarea"
                                                            rows={2}
                                                            maxLength={1000}
                                                            placeholder="Explain why this quantity differs from the suggested amount..."
                                                            value={
                                                                reasons[
                                                                    item.partId
                                                                ] || ""
                                                            }
                                                            disabled={disabled}
                                                            onChange={(event) =>
                                                                setReasons(
                                                                    (current) => ({
                                                                        ...current,
                                                                        [item.partId]:
                                                                            event.target
                                                                                .value,
                                                                    })
                                                                )
                                                            }
                                                        />

                                                        <span className="replenishment-field-hint">
                                                            A reason is required
                                                            when changing the
                                                            suggested quantity.
                                                        </span>
                                                    </div>
                                                </div>

                                                {changed && (
                                                    <div className="replenishment-adjustment-notice">
                                                        The planned quantity
                                                        differs from the
                                                        system suggestion.
                                                        Provide a reason
                                                        before creating the
                                                        plan.
                                                    </div>
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            </section>
                        )}

                        {busy && (
                            <div className="replenishment-loading">
                                <span className="replenishment-spinner" />
                                <span>
                                    {snapshot
                                        ? "Creating restocking plan..."
                                        : "Calculating suggestions..."}
                                </span>
                            </div>
                        )}
                    </div>
                </div>

                <footer className="replenishment-modal-footer">
                    <button
                        type="button"
                        className="replenishment-secondary-btn"
                        disabled={busy}
                        onClick={handleClose}
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        className="replenishment-primary-btn"
                        disabled={
                            disabled ||
                            !title.trim() ||
                            !validItems
                        }
                        onClick={save}
                    >
                        {busy && snapshot ? (
                            <>
                                <span className="replenishment-spinner replenishment-button-spinner" />
                                Creating...
                            </>
                        ) : (
                            "Create Restocking Plan"
                        )}
                    </button>
                </footer>
            </section>
        </div>
    );
}