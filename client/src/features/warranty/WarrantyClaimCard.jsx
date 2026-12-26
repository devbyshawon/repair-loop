import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API from "../../services/authService";

const when = (value) =>
    value ? new Date(value).toLocaleString() : "—";

const money = (value) =>
    new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
    }).format(value);

const getStatusClass = (status) =>
    `warranty-status warranty-status-${String(status || "pending")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}`;

function EvidenceImage({ claimId, ordinal, photo, onAuthError }) {
    const [state, setState] = useState({
        url: "",
        error: "",
    });

    useEffect(() => {
        const controller = new AbortController();
        let url;

        API.get(
            `/warranty-claims/${claimId}/evidence/${ordinal}`,
            {
                signal: controller.signal,
                responseType: "blob",
            }
        )
            .then((response) => {
                if (controller.signal.aborted) return;

                url = URL.createObjectURL(response.data);

                setState({
                    url,
                    error: "",
                });
            })
            .catch((error) => {
                if (controller.signal.aborted) return;

                onAuthError(error);

                setState({
                    url: "",
                    error: "Could not load evidence with your current access.",
                });
            });

        return () => {
            controller.abort();

            if (url) {
                URL.revokeObjectURL(url);
            }
        };
    }, [claimId, ordinal, onAuthError]);

    return (
        <div className="warranty-evidence-item">
            {state.url ? (
                <a
                    href={state.url}
                    target="_blank"
                    rel="noreferrer"
                    className="warranty-evidence-image-link"
                >
                    <img
                        src={state.url}
                        alt={photo.filename}
                    />
                </a>
            ) : (
                <div className="warranty-evidence-placeholder">
                    {state.error || "Loading evidence…"}
                </div>
            )}

            <span>{photo.filename}</span>
        </div>
    );
}

function ReviewForm({ claim, busy, onSubmit, onCancel }) {
    const [decision, setDecision] = useState("Covered");
    const [reason, setReason] = useState("");
    const [scopeAssessment, setScopeAssessment] = useState("");
    const [scope, setScope] = useState(claim.source.originalScope);
    const [withinScope, setWithinScope] = useState(false);
    const [duration, setDuration] = useState(
        claim.source.agreedDurationDays ?? ""
    );
    const [basis, setBasis] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [indices, setIndices] = useState(
        claim.source.items.map((_, index) => index)
    );
    const [error, setError] = useState("");

    const covered = decision === "Covered";
    const legacy = claim.source.agreedDurationDays === null;

    async function submit(event) {
        event.preventDefault();
        setError("");

        const body = {
            decision,
            reason,
            scopeAssessment,
            durationBasis: basis,
            ...(duration === ""
                ? {}
                : { agreedDurationDays: Number(duration) }),
            existingTermsConfirmed: confirmed,
            withinOriginalScope: covered && withinScope,
            coveredScope: covered ? scope : "",
            coveredItemIndices: covered ? indices : [],
        };

        const result = await onSubmit(body);

        if (!result.ok) {
            setError(result.message);
        }
    }

    return (
        <form className="warranty-modal-form" onSubmit={submit}>
            <div className="warranty-modal-section">
                <h3>Coverage Review</h3>

                {error && (
                    <div className="warranty-alert warranty-alert-error">
                        {error}
                    </div>
                )}

                <div className="warranty-information-box">
                    <p>
                        <strong>Original delivery:</strong>{" "}
                        {when(claim.source.deliveredAt)}
                    </p>

                    <p>
                        <strong>Claim submitted:</strong>{" "}
                        {when(claim.submittedAt)}
                    </p>

                    <p>
                        <strong>Original scope:</strong>
                    </p>

                    <p className="warranty-pre-wrap">
                        {claim.source.originalScope}
                    </p>

                    <p>
                        <strong>Agreed warranty terms:</strong>
                    </p>

                    <p className="warranty-pre-wrap">
                        {claim.source.warrantyTerms}
                    </p>
                </div>

                <label className="warranty-field">
                    <span>Coverage Decision</span>

                    <select
                        value={decision}
                        disabled={busy}
                        onChange={(event) => setDecision(event.target.value)}
                    >
                        <option value="Covered">Covered</option>
                        <option value="NotCovered">
                            Not covered — new quotation required
                        </option>
                    </select>
                </label>

                <label className="warranty-field">
                    <span>Originally Agreed Duration (Days)</span>

                    <input
                        type="number"
                        min="0"
                        max="1095"
                        step="1"
                        required={covered}
                        disabled={busy || !legacy}
                        value={duration}
                        onChange={(event) => setDuration(event.target.value)}
                    />
                </label>

                {legacy && (
                    <>
                        <div className="warranty-alert warranty-alert-info">
                            This older quotation stores duration in text.
                            Record only the duration actually agreed in those
                            terms; do not choose a new warranty period.
                        </div>

                        <label className="warranty-field">
                            <span>
                                Where the Originally Agreed Duration Is Documented
                            </span>

                            <textarea
                                rows="3"
                                maxLength="2000"
                                required={covered || duration !== ""}
                                disabled={busy}
                                value={basis}
                                onChange={(event) => setBasis(event.target.value)}
                            />
                        </label>

                        <label className="warranty-checkbox">
                            <input
                                type="checkbox"
                                required={covered || duration !== ""}
                                checked={confirmed}
                                disabled={busy}
                                onChange={(event) =>
                                    setConfirmed(event.target.checked)
                                }
                            />

                            <span>
                                I confirm this duration matches the original
                                agreed terms.
                            </span>
                        </label>
                    </>
                )}

                <label className="warranty-field">
                    <span>
                        How This Fault Relates to the Original Repair Scope
                    </span>

                    <textarea
                        rows="3"
                        maxLength="4000"
                        required
                        disabled={busy}
                        value={scopeAssessment}
                        onChange={(event) =>
                            setScopeAssessment(event.target.value)
                        }
                    />
                </label>

                <label className="warranty-field">
                    <span>Decision Explanation for the Customer</span>

                    <textarea
                        rows="3"
                        maxLength="4000"
                        required
                        disabled={busy}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                    />
                </label>

                {covered && (
                    <>
                        <label className="warranty-checkbox">
                            <input
                                type="checkbox"
                                required
                                checked={withinScope}
                                disabled={busy}
                                onChange={(event) =>
                                    setWithinScope(event.target.checked)
                                }
                            />

                            <span>
                                The covered work falls within the original
                                repair's agreed coverage.
                            </span>
                        </label>

                        <label className="warranty-field">
                            <span>Covered Follow-up Scope</span>

                            <textarea
                                rows="3"
                                maxLength="4000"
                                required
                                disabled={busy}
                                value={scope}
                                onChange={(event) => setScope(event.target.value)}
                            />
                        </label>

                        <div className="warranty-work-items">
                            <h4>
                                Select Original Work Items Covered at Zero Charge
                            </h4>

                            {claim.source.items.map((item, index) => (
                                <label
                                    className="warranty-checkbox"
                                    key={index}
                                >
                                    <input
                                        type="checkbox"
                                        checked={indices.includes(index)}
                                        disabled={busy}
                                        onChange={(event) =>
                                            setIndices((old) =>
                                                event.target.checked
                                                    ? [...old, index]
                                                    : old.filter(
                                                        (value) => value !== index
                                                    )
                                            )
                                        }
                                    />

                                    <span>
                                        {item.description} ({item.type},
                                        quantity {item.quantity}; originally{" "}
                                        {money(item.unitPrice)} each)
                                    </span>
                                </label>
                            ))}
                        </div>

                        <div className="warranty-alert warranty-alert-info">
                            Coverage is assessed at submission time. Covered
                            items remain at zero charge; additional work needs
                            a separately approved quotation.
                        </div>
                    </>
                )}

                <p className="warranty-form-note">
                    A linked follow-up request will be created. Staff must
                    record receipt and assessment, then issue a quotation for
                    the customer to accept.
                </p>
            </div>

            <div className="warranty-modal-actions">
                <button
                    type="button"
                    className="warranty-secondary-button"
                    disabled={busy}
                    onClick={onCancel}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="warranty-primary-action"
                    disabled={
                        busy ||
                        (covered && (!withinScope || !indices.length))
                    }
                >
                    Save Coverage Decision
                </button>
            </div>
        </form>
    );
}

export default function WarrantyClaimCard({
    claim,
    role,
    busy,
    onAction,
    onAuthError,
}) {
    const [showModal, setShowModal] = useState(false);
    const [dialog, setDialog] = useState("");
    const [showEvidence, setShowEvidence] = useState(false);
    const [explanation, setExplanation] = useState("");
    const [notProceeding, setNotProceeding] = useState(false);
    const [error, setError] = useState("");

    const followup = claim.followup;
    const source = claim.source;

    const earlyClosure =
        followup &&
        !followup.workStarted &&
        [
            "Submitted",
            "Received",
            "Assessing",
            "Awaiting approval",
            "Quotation rejected",
        ].includes(followup.status);

    function openDialog(mode) {
        setError("");
        setExplanation("");
        setNotProceeding(false);
        setDialog(mode);
    }

    async function act(mode, extra) {
        const result = await onAction(claim, mode, extra);

        if (result.ok) {
            setDialog("");
        } else {
            setError(result.message);
        }

        return result;
    }

    async function save(event) {
        event.preventDefault();

        await act(
            dialog,
            dialog === "withdraw"
                ? { reason: explanation }
                : {
                    explanation,
                    expectedFollowUpVersion: followup.__v,
                    notProceedingConfirmed: notProceeding,
                }
        );
    }

    return (
        <>
            <tr>
                <td>
                    <strong className="warranty-case-number">
                        {claim.claimNumber}
                    </strong>
                </td>

                <td>{source.caseNumber}</td>

                <td>
                    {source.device.brand} {source.device.model}
                </td>

                <td>
                    <span className={getStatusClass(claim.status)}>
                        {claim.status === "FollowUp"
                            ? "Follow-up"
                            : claim.status}
                    </span>
                </td>

                <td>
                    {claim.assessment ? (
                        <span
                            className={`warranty-status ${
                                claim.assessment.decision === "Covered"
                                    ? "warranty-status-covered"
                                    : "warranty-status-not-covered"
                            }`}
                        >
                            {claim.assessment.decision === "Covered"
                                ? "Covered"
                                : "Not covered"}
                        </span>
                    ) : (
                        <span className="warranty-status warranty-status-pending">
                            Pending review
                        </span>
                    )}
                </td>

                <td>{when(claim.submittedAt)}</td>

                <td>
                    <button
                        type="button"
                        className="warranty-view-details"
                        onClick={() => setShowModal(true)}
                    >
                        View Details
                    </button>
                </td>
            </tr>

            {showModal && (
                <div
                    className="warranty-modal-backdrop"
                    role="presentation"
                    onMouseDown={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !busy &&
                            !dialog
                        ) {
                            setShowModal(false);
                        }
                    }}
                >
                    <section
                        className="warranty-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`warranty-modal-${claim._id}`}
                    >
                        <header className="warranty-modal-header">
                            <div>
                                <span className="warranty-modal-eyebrow">
                                    Warranty Claim Details
                                </span>

                                <h2 id={`warranty-modal-${claim._id}`}>
                                    {claim.claimNumber}
                                </h2>

                                <span className={getStatusClass(claim.status)}>
                                    {claim.status === "FollowUp"
                                        ? "Follow-up"
                                        : claim.status}
                                </span>
                            </div>

                            <button
                                type="button"
                                className="warranty-modal-close"
                                disabled={busy}
                                onClick={() => setShowModal(false)}
                                aria-label="Close details"
                            >
                                ×
                            </button>
                        </header>

                        <div className="warranty-modal-body">
                            {/* Claim details */}
                            <section className="warranty-detail-section">
                                <h3>Claim Details</h3>

                                <div className="warranty-detail-grid">
                                    <div>
                                        <span>Original Case</span>
                                        <strong>{source.caseNumber}</strong>
                                    </div>

                                    <div>
                                        <span>Device</span>
                                        <strong>
                                            {source.device.brand}{" "}
                                            {source.device.model}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Original Return Delivered</span>
                                        <strong>{when(source.deliveredAt)}</strong>
                                    </div>

                                    <div>
                                        <span>Claim Submitted</span>
                                        <strong>{when(claim.submittedAt)}</strong>
                                    </div>
                                </div>

                                <div className="warranty-information-box">
                                    <h4>Recurring Fault</h4>
                                    <p className="warranty-pre-wrap">
                                        {claim.fault}
                                    </p>
                                </div>

                                <div className="warranty-resolution-line">
                                    <span>Claim Resolution</span>

                                    <strong>
                                        {claim.status === "Resolved"
                                            ? "Resolved"
                                            : claim.status === "Withdrawn"
                                                ? "Withdrawn"
                                                : claim.finalOutcome
                                                    ? "Final outcome recorded"
                                                    : "Not yet resolved"}
                                    </strong>
                                </div>
                            </section>

                            {/* Original repair and warranty */}
                            <section className="warranty-detail-section">
                                <h3>Repair Scope and Warranty</h3>

                                <div className="warranty-information-box">
                                    <h4>Original Repair Scope</h4>
                                    <p className="warranty-pre-wrap">
                                        {source.originalScope}
                                    </p>

                                    <h4>Agreed Warranty Terms</h4>
                                    <p className="warranty-pre-wrap">
                                        {source.warrantyTerms}
                                    </p>

                                    <h4>Agreed Duration</h4>
                                    <p>
                                        {source.agreedDurationDays === null
                                            ? "Duration recorded in original text terms; staff verification required."
                                            : `${source.agreedDurationDays} days from delivery.`}
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    className="warranty-primary-action"
                                    onClick={() =>
                                        setShowEvidence((value) => !value)
                                    }
                                >
                                    {showEvidence
                                        ? "Hide Evidence"
                                        : `View Evidence (${claim.evidence.length})`}
                                </button>

                                {showEvidence && (
                                    <div className="warranty-evidence-grid">
                                        {claim.evidence.map((photo, index) => (
                                            <EvidenceImage
                                                key={index}
                                                claimId={claim._id}
                                                ordinal={index}
                                                photo={photo}
                                                onAuthError={onAuthError}
                                            />
                                        ))}
                                    </div>
                                )}
                            </section>

                            {/* Coverage assessment */}
                            {claim.assessment && (
                                <section className="warranty-detail-section">
                                    <h3>Coverage Assessment</h3>

                                    <div className="warranty-information-box">
                                        <p>
                                            <strong>Decision:</strong>{" "}
                                            {claim.assessment.decision === "Covered"
                                                ? "Covered"
                                                : "Not covered"}
                                        </p>

                                        <h4>Decision Explanation</h4>
                                        <p className="warranty-pre-wrap">
                                            {claim.assessment.reason}
                                        </p>

                                        <h4>Scope Assessment</h4>
                                        <p className="warranty-pre-wrap">
                                            {claim.assessment.scopeAssessment}
                                        </p>

                                        {claim.assessment.expiresAt && (
                                            <p>
                                                <strong>Original Warranty End:</strong>{" "}
                                                {when(claim.assessment.expiresAt)}
                                                {" · "}
                                                {claim.assessment.withinWarranty
                                                    ? "Submitted within period"
                                                    : "Submitted outside period"}
                                            </p>
                                        )}

                                        {claim.assessment.decision === "Covered" && (
                                            <>
                                                <h4>Covered at Zero Charge</h4>
                                                <p>
                                                    {claim.assessment.coveredItems
                                                        .map((item) => item.description)
                                                        .join(", ")}
                                                </p>
                                            </>
                                        )}
                                    </div>
                                </section>
                            )}

                            {/* Follow-up */}
                            {followup && (
                                <section className="warranty-followup-section">
                                    <div className="warranty-followup-heading">
                                        <div>
                                            <span>Linked Repair</span>
                                            <h3>Follow-up Details</h3>
                                        </div>

                                        <span className={getStatusClass(followup.status)}>
                                            {followup.status}
                                        </span>
                                    </div>

                                    <div className="warranty-detail-grid">
                                        <div>
                                            <span>Follow-up Case</span>
                                            <strong>{followup.caseNumber}</strong>
                                        </div>

                                        <div>
                                            <span>Progress</span>
                                            <strong>{followup.progress}%</strong>
                                        </div>

                                        <div>
                                            <span>Outcome</span>
                                            <strong>{followup.outcome || "—"}</strong>
                                        </div>

                                        <div>
                                            <span>Quotation</span>
                                            <strong>
                                                {followup.quotation
                                                    ? `v${followup.quotation.version} · ${followup.quotation.status}`
                                                    : "Not issued yet"}
                                            </strong>
                                        </div>

                                        {followup.quotation && (
                                            <div>
                                                <span>Quotation Total</span>
                                                <strong>
                                                    {money(followup.quotation.total)}
                                                </strong>
                                            </div>
                                        )}
                                    </div>

                                    {followup.outcomeReason && (
                                        <div className="warranty-information-box">
                                            <h4>Outcome Explanation</h4>
                                            <p className="warranty-pre-wrap">
                                                {followup.outcomeReason}
                                            </p>
                                        </div>
                                    )}

                                    {!followup.receivedAt && (
                                        <p className="warranty-followup-note">
                                            Physical arrival at the centre must
                                            be recorded before repair work starts.
                                        </p>
                                    )}

                                    <div className="warranty-followup-links">
                                        <Link
                                            to={`/repairs/intake#case/${followup._id}`}
                                        >
                                            Receipt, Assessment and Quotation
                                        </Link>

                                        <Link
                                            to={`/repairs/execution#case/${followup._id}`}
                                        >
                                            Repair Progress and Quality
                                        </Link>

                                        {role !== "Technician" && (
                                            <Link to="/device-transport">
                                                Pickup or Return Delivery
                                            </Link>
                                        )}
                                    </div>

                                    {followup.finalOutcome && (
                                        <div className="warranty-information-box">
                                            <h4>Final Outcome</h4>
                                            <p>
                                                {followup.finalOutcome === "NotProceeding"
                                                    ? "Not proceeding"
                                                    : followup.finalOutcome}
                                            </p>
                                            <p className="warranty-pre-wrap">
                                                {followup.finalExplanation}
                                            </p>
                                            <p>
                                                Recorded: {when(followup.closedAt)}
                                            </p>
                                        </div>
                                    )}
                                </section>
                            )}

                            {claim.finalOutcome && (
                                <section className="warranty-detail-section">
                                    <h3>Final Claim Outcome</h3>

                                    <div className="warranty-information-box">
                                        <strong>
                                            {claim.finalOutcome === "NotProceeding"
                                                ? "Not proceeding"
                                                : claim.finalOutcome}
                                        </strong>

                                        <p className="warranty-pre-wrap">
                                            {claim.finalExplanation}
                                        </p>

                                        <p>Recorded: {when(claim.closedAt)}</p>
                                    </div>
                                </section>
                            )}

                            {/* Claim actions */}
                            {(claim.permissions.canReview ||
                                claim.permissions.canWithdraw ||
                                claim.permissions.canClose) && (
                                <section className="warranty-detail-section">
                                    <h3>Claim Actions</h3>

                                    <div className="warranty-action-list">
                                        {claim.permissions.canReview && (
                                            <button
                                                type="button"
                                                className="warranty-primary-action"
                                                disabled={busy}
                                                onClick={() => openDialog("review")}
                                            >
                                                Review Coverage
                                            </button>
                                        )}

                                        {claim.permissions.canWithdraw && (
                                            <button
                                                type="button"
                                                className="warranty-danger-button"
                                                disabled={busy}
                                                onClick={() => openDialog("withdraw")}
                                            >
                                                Withdraw Claim
                                            </button>
                                        )}

                                        {claim.permissions.canClose && (
                                            <button
                                                type="button"
                                                className="warranty-primary-action"
                                                disabled={busy}
                                                onClick={() => openDialog("close")}
                                            >
                                                Record Final Claim Outcome
                                            </button>
                                        )}
                                    </div>
                                </section>
                            )}

                            {/* Claim history */}
                            <section className="warranty-history-section">
                                <h3>
                                    Claim History
                                    <span>{claim.history.length}</span>
                                </h3>

                                {claim.history.length === 0 ? (
                                    <p>No history records available.</p>
                                ) : (
                                    <div className="warranty-history-list">
                                        {claim.history.map((event, index) => (
                                            <div
                                                className="warranty-history-item"
                                                key={index}
                                            >
                                                <span className="warranty-history-dot" />

                                                <div>
                                                    <strong>{event.action}</strong>
                                                    <time>{when(event.at)}</time>
                                                    <p className="warranty-pre-wrap">
                                                        {event.notes}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </div>

                        <footer className="warranty-modal-footer">
                            <button
                                type="button"
                                className="warranty-secondary-button"
                                disabled={busy}
                                onClick={() => setShowModal(false)}
                            >
                                Close
                            </button>
                        </footer>
                    </section>

                    {/* Review dialog */}
                    {dialog === "review" && (
                        <div className="warranty-action-backdrop">
                            <section className="warranty-action-dialog">
                                <ReviewForm
                                    claim={claim}
                                    busy={busy}
                                    onCancel={() => setDialog("")}
                                    onSubmit={(body) => act("review", body)}
                                />
                            </section>
                        </div>
                    )}

                    {/* Close and withdraw dialog */}
                    {["close", "withdraw"].includes(dialog) && (
                        <div className="warranty-action-backdrop">
                            <form
                                className="warranty-action-dialog"
                                onSubmit={save}
                            >
                                <div className="warranty-modal-section">
                                    <h3>
                                        {dialog === "withdraw"
                                            ? "Withdraw Unreviewed Claim"
                                            : "Record Final Claim Outcome"}
                                    </h3>

                                    {error && (
                                        <div className="warranty-alert warranty-alert-error">
                                            {error}
                                        </div>
                                    )}

                                    {dialog === "close" && (
                                        <div className="warranty-alert warranty-alert-info">
                                            The outcome will come from the saved
                                            follow-up repair. Repaired requires
                                            all current quality checks to pass.
                                            Unsuccessful and unrepairable work
                                            retain their true outcomes.
                                        </div>
                                    )}

                                    {dialog === "close" && earlyClosure && (
                                        <label className="warranty-checkbox">
                                            <input
                                                type="checkbox"
                                                required
                                                checked={notProceeding}
                                                disabled={busy}
                                                onChange={(event) =>
                                                    setNotProceeding(event.target.checked)
                                                }
                                            />

                                            <span>
                                                The customer is not proceeding
                                                with this unstarted follow-up;
                                                close it without recording a
                                                successful repair.
                                            </span>
                                        </label>
                                    )}

                                    <label className="warranty-field">
                                        <span>
                                            {dialog === "withdraw"
                                                ? "Withdrawal Reason"
                                                : "Final Explanation for the Customer"}
                                        </span>

                                        <textarea
                                            rows="4"
                                            required
                                            disabled={busy}
                                            maxLength={
                                                dialog === "withdraw" ? 1000 : 4000
                                            }
                                            value={explanation}
                                            onChange={(event) =>
                                                setExplanation(event.target.value)
                                            }
                                        />
                                    </label>
                                </div>

                                <div className="warranty-modal-actions">
                                    <button
                                        type="button"
                                        className="warranty-secondary-button"
                                        disabled={busy}
                                        onClick={() => setDialog("")}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className={
                                            dialog === "withdraw"
                                                ? "warranty-danger-button"
                                                : "warranty-primary-action"
                                        }
                                        disabled={
                                            busy ||
                                            !explanation.trim() ||
                                            (dialog === "close" &&
                                                earlyClosure &&
                                                !notProceeding)
                                        }
                                    >
                                        {dialog === "withdraw"
                                            ? "Withdraw Claim"
                                            : "Save Final Outcome"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}
                </div>
            )}
        </>
    );
}