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
        OPEN: "warranty-status-pending",
        SUBMITTED: "warranty-status-submitted",
        APPROVED: "warranty-status-covered",
        REJECTED: "warranty-status-not-covered",
        CLOSED: "warranty-status-closed",
    };

    return classes[status] || "";
};

function DetailItem({ label, value }) {
    return (
        <div>
            <span>{label}</span>
            <strong>{value ?? "-"}</strong>
        </div>
    );
}

function InformationNote({ label, children }) {
    return (
        <div className="warranty-information-box">
            <h4>{label}</h4>
            <p className="warranty-pre-wrap">{children || "-"}</p>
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
        <div className={`warranty-alert warranty-alert-${type === "warning" ? "info" : type}`} role="status">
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
                className="warranty-modal-backdrop"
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
                    className="warranty-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="supplier-claim-details-title"
                >
                    <header className="warranty-modal-header">
                        <div>
                            <p className="warranty-modal-eyebrow">
                                Supplier Management
                            </p>
                            <h2 id="supplier-claim-details-title">{claim?.claimNumber || "Supplier Claim Details"}</h2>
{claim && (<span className={`warranty-status ${getStatusClass(claim.status)}`}>{claimLabel(claim.status)}</span>)}
                        </div>

                        <button
                            type="button"
                            className="warranty-modal-close"
                            onClick={onClose}
                            disabled={Boolean(action)}
                            aria-label="Close dialog"
                        >
                            ×
                        </button>
                    </header>

                    <div className="warranty-modal-body">
                        {error && renderAlert(error, "error")}

                        {message && (
                            <div className="warranty-alert warranty-alert-success">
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
                            <div className="warranty-loading">
                                Loading supplier claim...
                            </div>
                        ) : (
                            claim &&
                            !error && (
                                <>
                                    {/* Claim overview */}
                                    <section className="warranty-detail-section">
                                        <div className="warranty-resolution-line">
                                            <div>
                                                <span className="warranty-modal-eyebrow">
                                                    Claim reference
                                                </span>
                                                <h3>{claim.claimNumber}</h3>
                                            </div>

                                            <span
                                                className={`warranty-status ${getStatusClass(
                                                    claim.status
                                                )}`}
                                            >
                                                {claimLabel(claim.status)}
                                            </span>
                                        </div>

                                        <div className="warranty-detail-grid">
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
                                    <section className="warranty-detail-section">
                                        <h3>
                                            Defect and evidence
                                        </h3>

                                        <div className="warranty-detail-grid">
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
                                    <section className="warranty-detail-section">
                                        <h3>
                                            Quantity and resolution
                                        </h3>

                                        <div className="warranty-detail-grid">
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
                                        <section className="warranty-detail-section">
                                            <h3>
                                                Latest supplier response
                                            </h3>

                                            <InformationNote label="Supplier response">
                                                {claim.supplierResponse}
                                            </InformationNote>
                                        </section>
                                    )}

                                    {/* Decision information */}
                                    {claim.decisionNote && (
                                        <section className="warranty-detail-section">
                                            <h3>
                                                Decision information
                                            </h3>

                                            <div className="warranty-detail-grid">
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
                                        <section className="warranty-detail-section">
                                            <h3>
                                                Closure information
                                            </h3>

                                            <div className="warranty-detail-grid">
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
                                    <section className="warranty-detail-section">
                                        <h3>
                                            Available actions
                                        </h3>

                                        {actions.length > 0 ? (
                                            <div className="warranty-action-list">
                                                {actions.map((item) => (
                                                    <button
                                                        key={item}
                                                        type="button"
                                                        className="warranty-primary-action"
                                                        onClick={() =>
                                                            setAction(item)
                                                        }
                                                    >
                                                        {actionLabels[item]}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="warranty-form-note">
                                                No workflow actions are
                                                currently available for this
                                                claim and your assigned
                                                permissions.
                                            </div>
                                        )}
                                    </section>

                                    {/* Claim history */}
                                    <section className="warranty-detail-section">
                                        <div className="warranty-resolution-line">
                                            <div>
                                                <h3>
                                                    Claim history
                                                </h3>
                                                <p>
                                                    Review workflow events,
                                                    returns and settlements.
                                                </p>
                                            </div>

                                            <span className="warranty-modal-eyebrow">
                                                Bangladesh time
                                            </span>
                                        </div>

                                        <label className="warranty-field">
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

                                        <div className="warranty-history-list">
                                            {records.length === 0 && (
                                                <div className="warranty-form-note">
                                                    No records for this history
                                                    type.
                                                </div>
                                            )}

                                            {records.map((record) => (
                                                <article key={record._id} className="warranty-history-item">
<span className="warranty-history-dot" />
<div>
                                                    <div className="warranty-resolution-line">
                                                        <strong>
                                                            {claimLabel(
                                                                record.type
                                                            )}
                                                        </strong>

                                                        <span className="warranty-modal-eyebrow">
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

                                                    <p className="warranty-pre-wrap">
                                                        {record.note}
                                                    </p>
                                                </div>
</article>
                                            ))}
                                        </div>

                                        {pages > 1 && (
                                            <div className="f4-pagination">
                                                <button
                                                    type="button"
                                                    className="warranty-secondary-button"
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
                                                    className="warranty-secondary-button"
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

                    <footer className="warranty-modal-footer">
                        <button
                            type="button"
                            className="warranty-secondary-button"
                            onClick={reload}
                            disabled={loading}
                        >
                            Refresh
                        </button>

                        <button
                            type="button"
                            className="warranty-primary-action"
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