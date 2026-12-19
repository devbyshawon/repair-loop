import { useEffect, useState } from "react";

import SupplierClaimActionDialog from "./SupplierClaimActionDialog";

import {
    claimErrorMessage,
    claimLabel,
    formatClaimDate,
    formatClaimMoney,
} from "../utils/supplierClaimUtils";

const actionLabels = {
    submit: "Record Submission",
    response: "Supplier Response",
    decision: "Review Claim",
    return: "Record Return",
    replacement: "Record Replacement",
    credit: "Record Credit",
    close: "Close Claim",
};

const getStatusClass = (status) => {
    const classes = {
        OPEN: "repair-status--pending",
        SUBMITTED: "repair-status--submitted",
        APPROVED: "repair-status--approved",
        REJECTED: "repair-status--rejected",
        CLOSED: "repair-status--cancelled",
    };

    return classes[status] || "";
};

function DetailItem({ label, value }) {
    return (
        <div className="f4-device-information">
            <span className="repair-eyebrow">{label}</span>
            <strong className="supplier-claim-detail-value">
                {value ?? "-"}
            </strong>
        </div>
    );
}

function InformationNote({ label, children }) {
    return (
        <div className="f4-device-information">
            <span className="repair-eyebrow">{label}</span>
            <p className="supplier-claim-detail-value preserve-whitespace">
                {children || "-"}
            </p>
        </div>
    );
}

export default function SupplierClaimDetailsDialog({
    api,
    claimId,
    permissions,
    onClose,
    onChanged,
}) {
    const [claim, setClaim] = useState(null);
    const [records, setRecords] = useState([]);
    const [historyType, setHistoryType] = useState("events");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [action, setAction] = useState(null);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getClaim(claimId),
            api.getHistory(claimId, {
                type: historyType,
                page,
                limit: 10,
            }),
        ])
            .then(([claimResult, historyResult]) => {
                if (!active) return;

                setClaim(claimResult.data);
                setRecords(historyResult.data);
                setPages(historyResult.pagination.pages);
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
    }, [api, claimId, historyType, page, refresh]);

    const reload = () => {
        setError("");
        setLoading(true);
        setRefresh((value) => value + 1);
    };

    const handleCompleted = (result) => {
        setAction(null);
        setMessage(result.message || "Claim updated.");
        reload();
        onChanged();
    };

    const actions = [];

    if (claim) {
        const canManage = permissions?.canManageClaims;
        const canReview = permissions?.canReviewClaims;

        const resolved =
            (claim.replacementQuantity || 0) +
            (claim.creditedQuantity || 0);

        const returned = claim.returnedQuantity || 0;

        const settlementAvailable =
            resolved < claim.quantity &&
            (!claim.returnRequired || returned > resolved);

        if (canManage && claim.status === "OPEN") {
            actions.push("submit");
        }

        if (canManage && claim.status === "SUBMITTED") {
            actions.push("response");
        }

        if (
            canReview &&
            claim.status === "SUBMITTED" &&
            claim.supplierResponse?.trim()
        ) {
            actions.push("decision");
        }

        if (claim.status === "APPROVED") {
            if (canManage && returned < claim.quantity) {
                actions.push("return");
            }

            if (
                canManage &&
                settlementAvailable &&
                claim.approvedResolution === "REPLACEMENT"
            ) {
                actions.push("replacement");
            }

            if (
                canReview &&
                settlementAvailable &&
                claim.approvedResolution === "CREDIT"
            ) {
                actions.push("credit");
            }

            const fullySettled =
                (claim.approvedResolution === "REPLACEMENT" &&
                    claim.replacementQuantity === claim.quantity &&
                    (claim.creditedQuantity || 0) === 0) ||
                (claim.approvedResolution === "CREDIT" &&
                    claim.creditedQuantity === claim.quantity &&
                    (claim.replacementQuantity || 0) === 0);

            const returnsComplete =
                !claim.returnRequired ||
                returned === claim.quantity;

            if (canReview && fullySettled && returnsComplete) {
                actions.push("close");
            }
        }

        if (canReview && claim.status === "REJECTED") {
            actions.push("close");
        }
    }

    const renderAlert = (text, type = "info") => (
        <div className={`repair-alert f4-alert-${type}`} role="status">
            {text}
        </div>
    );

    const changeHistoryType = (value) => {
        setHistoryType(value);
        setPage(1);
        setLoading(true);
        setError("");
    };

    const changePage = (value) => {
        setPage(value);
        setLoading(true);
        setError("");
    };

    return (
        <>
            <div
                className="repair-modal-backdrop"
                onMouseDown={(event) => {
                    if (
                        event.target === event.currentTarget &&
                        !action
                    ) {
                        onClose();
                    }
                }}
            >
                <section
                    className="repair-modal f4-editor-modal supplier-claim-details-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="supplier-claim-details-title"
                >
                    <header className="repair-modal-header">
                        <div>
                            <p className="repair-eyebrow">
                                Supplier Management
                            </p>
                            <h2 id="supplier-claim-details-title">
                                Supplier Claim Details
                            </h2>
                            <p>
                                Review claim information, workflow actions and
                                history.
                            </p>
                        </div>

                        <button
                            type="button"
                            className="repair-modal-close"
                            onClick={onClose}
                            disabled={Boolean(action)}
                            aria-label="Close dialog"
                        >
                            ×
                        </button>
                    </header>

                    <div className="repair-modal-content">
                        {error && renderAlert(error, "error")}

                        {message && (
                            <div className="repair-alert f4-alert-success">
                                <span>{message}</span>
                                <button
                                    type="button"
                                    onClick={() => setMessage("")}
                                    aria-label="Dismiss message"
                                >
                                    ×
                                </button>
                            </div>
                        )}

                        {loading ? (
                            <div className="intake-loading">
                                Loading supplier claim...
                            </div>
                        ) : (
                            claim &&
                            !error && (
                                <>
                                    {/* Claim overview */}
                                    <section className="intake-assessment-card">
                                        <div className="repair-list-heading">
                                            <div>
                                                <span className="repair-eyebrow">
                                                    Claim reference
                                                </span>
                                                <h3>{claim.claimNumber}</h3>
                                            </div>

                                            <span
                                                className={`repair-status ${getStatusClass(
                                                    claim.status
                                                )}`}
                                            >
                                                {claimLabel(claim.status)}
                                            </span>
                                        </div>

                                        <div className="repair-form-grid">
                                            <DetailItem
                                                label="Part"
                                                value={claim.part?.name || "-"}
                                            />
                                            <DetailItem
                                                label="Part code"
                                                value={
                                                    claim.part?.partCode || "-"
                                                }
                                            />
                                            <DetailItem
                                                label="Purchase order"
                                                value={
                                                    claim.purchaseOrder
                                                        ?.orderNumber || "-"
                                                }
                                            />
                                            <DetailItem
                                                label="Supplier"
                                                value={claim.supplierName}
                                            />
                                            <DetailItem
                                                label="Offer reference"
                                                value={claim.offerReference}
                                            />
                                            <DetailItem
                                                label="Defective-part origin"
                                                value={claimLabel(claim.origin)}
                                            />
                                            <DetailItem
                                                label="Created"
                                                value={formatClaimDate(
                                                    claim.createdAt
                                                )}
                                            />
                                            <DetailItem
                                                label="Created by"
                                                value={
                                                    claim.createdBy?.fullName ||
                                                    "-"
                                                }
                                            />
                                        </div>
                                    </section>

                                    {/* Defect and evidence */}
                                    <section className="intake-assessment-card">
                                        <h3 className="intake-section-heading">
                                            Defect and evidence
                                        </h3>

                                        <div className="repair-form-grid">
                                            <InformationNote label="Warranty terms">
                                                {claim.warrantyTerms}
                                            </InformationNote>

                                            <InformationNote label="Defect description">
                                                {claim.defectDescription}
                                            </InformationNote>

                                            <InformationNote label="Supporting evidence notes">
                                                {claim.evidenceNote}
                                            </InformationNote>
                                        </div>
                                    </section>

                                    {/* Quantity and resolution */}
                                    <section className="intake-assessment-card">
                                        <h3 className="intake-section-heading">
                                            Quantity and resolution
                                        </h3>

                                        <div className="repair-form-grid">
                                            {[
                                                {
                                                    label: "Claim quantity",
                                                    value: claim.quantity,
                                                },
                                                {
                                                    label: "Returned",
                                                    value:
                                                        claim.returnedQuantity ||
                                                        0,
                                                },
                                                {
                                                    label: "Replaced",
                                                    value:
                                                        claim.replacementQuantity ||
                                                        0,
                                                },
                                                {
                                                    label: "Credited quantity",
                                                    value:
                                                        claim.creditedQuantity ||
                                                        0,
                                                },
                                                {
                                                    label: "Recorded credit",
                                                    value: formatClaimMoney(
                                                        claim.creditAmountMinor
                                                    ),
                                                },
                                                {
                                                    label: "Return required",
                                                    value: claim.returnRequired
                                                        ? "Yes"
                                                        : "No",
                                                },
                                            ].map((item) => (
                                                <DetailItem
                                                    key={item.label}
                                                    label={item.label}
                                                    value={item.value}
                                                />
                                            ))}

                                            <DetailItem
                                                label="Requested resolution"
                                                value={claimLabel(
                                                    claim.requestedResolution
                                                )}
                                            />
                                            <DetailItem
                                                label="Approved resolution"
                                                value={claimLabel(
                                                    claim.approvedResolution
                                                )}
                                            />
                                        </div>
                                    </section>

                                    {/* Supplier response */}
                                    {claim.supplierResponse && (
                                        <section className="intake-assessment-card">
                                            <h3 className="intake-section-heading">
                                                Latest supplier response
                                            </h3>

                                            <InformationNote label="Supplier response">
                                                {claim.supplierResponse}
                                            </InformationNote>
                                        </section>
                                    )}

                                    {/* Decision information */}
                                    {claim.decisionNote && (
                                        <section className="intake-assessment-card">
                                            <h3 className="intake-section-heading">
                                                Decision information
                                            </h3>

                                            <div className="repair-form-grid">
                                                <InformationNote label="Decision notes">
                                                    {claim.decisionNote}
                                                </InformationNote>

                                                <DetailItem
                                                    label="Reviewed by"
                                                    value={
                                                        claim.decidedBy
                                                            ?.fullName || "-"
                                                    }
                                                />
                                                <DetailItem
                                                    label="Reviewed at"
                                                    value={formatClaimDate(
                                                        claim.decidedAt
                                                    )}
                                                />
                                            </div>
                                        </section>
                                    )}

                                    {/* Closure information */}
                                    {claim.status === "CLOSED" && (
                                        <section className="intake-assessment-card">
                                            <h3 className="intake-section-heading">
                                                Closure information
                                            </h3>

                                            <div className="repair-form-grid">
                                                <InformationNote label="Closure notes">
                                                    {claim.closureNote}
                                                </InformationNote>

                                                <DetailItem
                                                    label="Closed by"
                                                    value={
                                                        claim.closedBy
                                                            ?.fullName || "-"
                                                    }
                                                />
                                                <DetailItem
                                                    label="Closed at"
                                                    value={formatClaimDate(
                                                        claim.closedAt
                                                    )}
                                                />
                                            </div>
                                        </section>
                                    )}

                                    {/* Available workflow actions */}
                                    <section className="intake-assessment-card">
                                        <h3 className="intake-section-heading">
                                            Available actions
                                        </h3>

                                        {actions.length > 0 ? (
                                            <div className="repair-action-row">
                                                {actions.map((item) => (
                                                    <button
                                                        key={item}
                                                        type="button"
                                                        className="repair-primary-btn"
                                                        onClick={() =>
                                                            setAction(item)
                                                        }
                                                    >
                                                        {actionLabels[item]}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="intake-empty">
                                                No workflow actions are
                                                currently available for this
                                                claim and your assigned
                                                permissions.
                                            </div>
                                        )}
                                    </section>

                                    {/* Claim history */}
                                    <section className="intake-assessment-card">
                                        <div className="repair-list-heading">
                                            <div>
                                                <h3 className="intake-section-heading">
                                                    Claim history
                                                </h3>
                                                <p>
                                                    Review workflow events,
                                                    returns and settlements.
                                                </p>
                                            </div>

                                            <span className="repair-eyebrow">
                                                Bangladesh time
                                            </span>
                                        </div>

                                        <label className="repair-field">
                                            <span>History type</span>
                                            <select
                                                value={historyType}
                                                onChange={(event) =>
                                                    changeHistoryType(
                                                        event.target.value
                                                    )
                                                }
                                            >
                                                <option value="events">
                                                    Workflow events
                                                </option>
                                                <option value="settlements">
                                                    Returns and settlements
                                                </option>
                                            </select>
                                        </label>

                                        <div className="supplier-claim-history-list">
                                            {records.length === 0 && (
                                                <div className="intake-empty">
                                                    No records for this history
                                                    type.
                                                </div>
                                            )}

                                            {records.map((record) => (
                                                <article
                                                    key={record._id}
                                                    className="f4-device-information"
                                                >
                                                    <div className="repair-list-heading">
                                                        <strong>
                                                            {claimLabel(
                                                                record.type
                                                            )}
                                                        </strong>

                                                        <span className="repair-eyebrow">
                                                            {formatClaimDate(
                                                                record.createdAt
                                                            )}
                                                        </span>
                                                    </div>

                                                    <p>
                                                        Recorded by:{" "}
                                                        {record.recordedBy
                                                            ?.fullName || "-"}
                                                    </p>

                                                    {historyType === "events" ? (
                                                        <p>
                                                            {claimLabel(
                                                                record.previousStatus
                                                            )}
                                                            {" → "}
                                                            {claimLabel(
                                                                record.nextStatus
                                                            )}

                                                            {record.type ===
                                                                "DECISION" &&
                                                                record.approvedResolution && (
                                                                    <>
                                                                        {" · "}
                                                                        Resolution:{" "}
                                                                        {claimLabel(
                                                                            record.approvedResolution
                                                                        )}
                                                                        {" · "}
                                                                        Return
                                                                        required:{" "}
                                                                        {record.returnRequired
                                                                            ? "Yes"
                                                                            : "No"}
                                                                    </>
                                                                )}
                                                        </p>
                                                    ) : (
                                                        <p>
                                                            Quantity:{" "}
                                                            {record.quantity}
                                                            <br />
                                                            Reference:{" "}
                                                            {record.externalReference}
                                                            <br />
                                                            Occurred:{" "}
                                                            {formatClaimDate(
                                                                record.occurredAt
                                                            )}
                                                            {record.type ===
                                                                "CREDIT" && (
                                                                <>
                                                                    <br />
                                                                    Credit:{" "}
                                                                    {formatClaimMoney(
                                                                        record.amountMinor
                                                                    )}
                                                                </>
                                                            )}
                                                        </p>
                                                    )}

                                                    <p className="preserve-whitespace">
                                                        {record.note}
                                                    </p>
                                                </article>
                                            ))}
                                        </div>

                                        {pages > 1 && (
                                            <div className="f4-pagination">
                                                <button
                                                    type="button"
                                                    className="repair-secondary-btn"
                                                    disabled={page <= 1}
                                                    onClick={() =>
                                                        changePage(page - 1)
                                                    }
                                                >
                                                    Previous
                                                </button>

                                                <span>
                                                    Page {page} of {pages}
                                                </span>

                                                <button
                                                    type="button"
                                                    className="repair-secondary-btn"
                                                    disabled={page >= pages}
                                                    onClick={() =>
                                                        changePage(page + 1)
                                                    }
                                                >
                                                    Next
                                                </button>
                                            </div>
                                        )}
                                    </section>
                                </>
                            )
                        )}
                    </div>

                    <footer className="repair-modal-footer">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            onClick={reload}
                            disabled={loading}
                        >
                            Refresh
                        </button>

                        <button
                            type="button"
                            className="repair-primary-btn"
                            onClick={onClose}
                        >
                            Close
                        </button>
                    </footer>
                </section>
            </div>

            {action && (
                <SupplierClaimActionDialog
                    api={api}
                    claimId={claimId}
                    action={action}
                    onClose={() => {
                        setAction(null);
                        reload();
                    }}
                    onCompleted={handleCompleted}
                />
            )}
        </>
    );
}