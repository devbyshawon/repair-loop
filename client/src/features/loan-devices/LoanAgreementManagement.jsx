import { useEffect, useState } from "react";
import API from "../../services/authService";
import {
    LoanReceiptDialog,
    LoanInspectionDialog,
} from "./LoanReturnDialogs";

const PAGE_SIZE = 10;

const statusLabels = {
    Reserved: "Reserved",
    Issued: "Issued",
    ReturnRequested: "Return requested",
    AwaitingInspection: "Awaiting inspection",
    Returned: "Returned",
    Cancelled: "Cancelled",
    Overdue: "Overdue",
    All: "All agreements",
};

const statusClasses = {
    Reserved: "repair-status--submitted",
    Issued: "repair-status--in-progress",
    ReturnRequested: "repair-status--pending",
    AwaitingInspection: "repair-status--assessing",
    Returned: "repair-status--completed",
    Cancelled: "repair-status--cancelled",
};

function errorMessage(error) {
    return (
        error.response?.data?.message ||
        error.message ||
        "Unable to complete the request."
    );
}

function formatDate(value) {
    return value ? new Date(value).toLocaleString() : "Not recorded";
}

function defaultDueDate() {
    const date = new Date(Date.now() + 7 * 86400000);
    return new Date(
        date.getTime() - date.getTimezoneOffset() * 60000
    )
        .toISOString()
        .slice(0, 16);
}

function LoanIssueDialog({ agreement, onConfirm, onClose }) {
    const [dueDate, setDueDate] = useState(defaultDueDate);
    const [condition, setCondition] = useState(
        agreement.device?.condition || "Good"
    );
    const [notes, setNotes] = useState(
        agreement.device?.conditionNotes || ""
    );
    const [accessories, setAccessories] = useState(
        (agreement.device?.accessories || []).join("\n")
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    async function handleSubmit(event) {
        event.preventDefault();

        if (saving) return;

        const parsedDueDate = new Date(dueDate);

        const items = accessories
            .split(/\r?\n/)
            .map((item) => item.trim())
            .filter(Boolean);

        if (
            !dueDate ||
            Number.isNaN(parsedDueDate.getTime()) ||
            parsedDueDate.getTime() <= Date.now()
        ) {
            setError(
                "Choose a due date and time after the current time."
            );
            return;
        }

        if (notes.trim().length > 2000) {
            setError(
                "Condition notes must contain no more than 2000 characters."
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

        setSaving(true);
        setError("");

        try {
            await onConfirm({
                dueDate: parsedDueDate.toISOString(),
                handoverCondition: {
                    condition,
                    notes: notes.trim(),
                    accessories: items,
                },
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
                className="repair-modal f4-issue-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f4-issue-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">DEVICE HANDOVER</p>
                        <h2 id="f4-issue-title">Issue loan device</h2>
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
                        <div className="f4-record-note">
                            <span>Borrower</span>
                            <p>
                                {agreement.request?.contactName ||
                                    agreement.customer?.fullName}
                            </p>
                        </div>

                        <div className="repair-alert f4-alert-info">
                            Confirm this when handing over the device. The
                            actual issue time is recorded when you save.
                            Record the condition and accessories handed over.
                        </div>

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
                                <span>Due date and time *</span>
                                <input
                                    type="datetime-local"
                                    value={dueDate}
                                    onChange={(event) =>
                                        setDueDate(event.target.value)
                                    }
                                    required
                                    disabled={saving}
                                />
                                <small>
                                    Use your local date and time. The due time
                                    must be in the future.
                                </small>
                            </label>

                            <label className="repair-field f4-field-full">
                                <span>Condition at handover *</span>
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
                                <span>Handover condition notes</span>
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
                                <span>Accessories handed over</span>
                                <textarea
                                    rows={3}
                                    value={accessories}
                                    onChange={(event) =>
                                        setAccessories(event.target.value)
                                    }
                                    disabled={saving}
                                />
                                <small>
                                    Enter one accessory per line. Maximum 50
                                    accessories, 100 characters per item.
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
                            disabled={saving || !dueDate}
                        >
                            {saving ? "Saving..." : "Confirm issue"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}

function LoanAgreementManagement({
    refreshKey = 0,
    onChanged,
    onAccessDenied,
}) {
    const [result, setResult] = useState({
        key: "",
        agreements: [],
        total: 0,
        error: "",
    });

    const [status, setStatus] = useState("Reserved");
    const [page, setPage] = useState(1);
    const [reloadVersion, setReloadVersion] = useState(0);
    const [notice, setNotice] = useState("");
    const [issuing, setIssuing] = useState(null);
    const [returnAction, setReturnAction] = useState(null);

    const requestKey =
        `${status}:${page}:${reloadVersion}:${refreshKey}`;

    const agreements = result.agreements;
    const total = result.total;
    const loading = result.key !== requestKey;
    const error = loading ? "" : result.error;

    useEffect(() => {
        const controller = new AbortController();

        async function loadAgreements() {
            try {
                const { data } = await API.get(
                    "/loan-agreements/manage",
                    {
                        params: {
                            status,
                            page,
                            limit: PAGE_SIZE,
                        },
                        signal: controller.signal,
                    }
                );

                if (controller.signal.aborted) return;

                if (
                    !data.success ||
                    !Array.isArray(data.agreements)
                ) {
                    throw new Error(
                        "The server returned an invalid agreement list."
                    );
                }

                const lastPage = Math.max(
                    1,
                    Math.ceil(data.total / PAGE_SIZE)
                );

                if (page > lastPage) {
                    setPage(lastPage);
                    return;
                }

                setResult({
                    key: requestKey,
                    agreements: data.agreements,
                    total: data.total,
                    error: "",
                });
            } catch (requestError) {
                if (!controller.signal.aborted) {
                    setResult({
                        key: requestKey,
                        agreements: [],
                        total: 0,
                        error: errorMessage(requestError),
                    });

                    onAccessDenied?.(requestError);
                }
            }
        }

        loadAgreements();
        return () => controller.abort();
    }, [status, page, requestKey, onAccessDenied]);

    async function confirmIssue(details) {
        let responseMessage;

        try {
            const { data } = await API.post(
                `/loan-agreements/${encodeURIComponent(issuing._id)}/issue`,
                details
            );

            if (!data.success) {
                throw new Error(
                    data.message ||
                        "The device issue was not confirmed."
                );
            }

            responseMessage = data.message;
        } catch (requestError) {
            onAccessDenied?.(requestError);
            throw new Error(errorMessage(requestError), {
                cause: requestError,
            });
        }

        setIssuing(null);
        setNotice(responseMessage || "Loan device issued.");
        setReloadVersion((value) => value + 1);
        onChanged?.();
    }

    async function confirmReturn(details) {
        const { agreement, mode } = returnAction;
        let responseMessage;

        try {
            const url =
                `/loan-agreements/${encodeURIComponent(agreement._id)}/${mode}`;

            const { data } =
                mode === "receive"
                    ? await API.post(url)
                    : await API.post(url, details);

            if (!data.success) {
                throw new Error(
                    data.message ||
                        "The return update was not confirmed."
                );
            }

            responseMessage = data.message;
        } catch (requestError) {
            onAccessDenied?.(requestError);
            throw new Error(errorMessage(requestError), {
                cause: requestError,
            });
        }

        setReturnAction(null);
        setNotice(responseMessage || "Return record updated.");
        setReloadVersion((value) => value + 1);
        onChanged?.();
    }

    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <section className="repair-list-card f4-agreement-management">
            <div className="repair-list-heading">
                <div>
                    <p className="repair-eyebrow">LOAN LIFECYCLE</p>
                    <h2>Loan Agreements and Returns</h2>
                    <p>
                        Issue reserved devices and monitor loan status,
                        receipt and overdue returns.
                    </p>
                </div>

                <div className="f4-heading-actions">
                    <label className="repair-field f4-inline-filter">
                        <span>Agreement status</span>
                        <select
                            value={status}
                            onChange={(event) => {
                                setStatus(event.target.value);
                                setPage(1);
                            }}
                            disabled={loading}
                        >
                            {Object.entries(statusLabels).map(
                                ([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                )
                            )}
                        </select>
                    </label>

                    <button
                        type="button"
                        className="repair-refresh-btn"
                        disabled={loading}
                        onClick={() =>
                            setReloadVersion((value) => value + 1)
                        }
                    >
                        Refresh
                    </button>
                </div>
            </div>

            {notice && (
                <div className="repair-alert f4-alert-success" role="status">
                    <span>{notice}</span>
                    <button
                        type="button"
                        className="f4-alert-close"
                        aria-label="Dismiss notification"
                        onClick={() => setNotice("")}
                    >
                        ×
                    </button>
                </div>
            )}

            {loading ? (
                <div className="repair-empty">
                    <p>Loading managed loan agreements...</p>
                </div>
            ) : error ? (
                <div className="repair-alert f4-alert-error" role="alert">
                    {error}
                </div>
            ) : agreements.length === 0 ? (
                <div className="repair-empty">
                    <h3>No matching loan agreements</h3>
                    <p>
                        There are no agreements under the selected status.
                    </p>
                </div>
            ) : (
                <div className="f4-record-list">
                    {agreements.map((agreement) => {
                        const canIssue =
                            agreement.status === "Reserved" &&
                            !agreement.closedAt &&
                            agreement.device?.status === "Reserved" &&
                            String(agreement.device.activeLoan) ===
                                agreement._id;

                        const canReceive =
                            ["Issued", "ReturnRequested"].includes(
                                agreement.status
                            ) &&
                            !agreement.closedAt &&
                            !agreement.receivedAt &&
                            Boolean(agreement.issuedAt) &&
                            agreement.device?.status === "Issued" &&
                            String(agreement.device.activeLoan) ===
                                agreement._id;

                        const canInspect =
                            agreement.status === "AwaitingInspection" &&
                            !agreement.closedAt &&
                            Boolean(agreement.receivedAt) &&
                            Boolean(agreement.handoverCondition) &&
                            agreement.device?.status ===
                                "AwaitingInspection" &&
                            String(agreement.device.activeLoan) ===
                                agreement._id;

                        return (
                            <article
                                className="f4-record-card"
                                key={agreement._id}
                            >
                                <div className="f4-record-card-header">
                                    <div>
                                        <h3>
                                            {agreement.device?.name ||
                                                "Device unavailable"}
                                        </h3>
                                        <span className="f4-table-secondary">
                                            {agreement.device?.deviceCode}
                                        </span>
                                    </div>

                                    <div className="f4-status-group">
                                        <span
                                            className={`repair-status ${statusClasses[agreement.status] || "repair-status--submitted"}`}
                                        >
                                            {statusLabels[agreement.status] ||
                                                agreement.status}
                                        </span>

                                        {agreement.isOverdue && (
                                            <span className="repair-status repair-status--rejected">
                                                Overdue
                                            </span>
                                        )}

                                        {agreement.wasReturnedLate && (
                                            <span className="repair-status repair-status--pending">
                                                Returned late
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="f4-record-details">
                                    <div>
                                        <span>Borrower</span>
                                        <strong>
                                            {agreement.request?.contactName ||
                                                agreement.customer?.fullName ||
                                                "Customer unavailable"}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Contact</span>
                                        <strong>
                                            {agreement.request?.contactPhone ||
                                                agreement.customer?.phone ||
                                                "Not supplied"}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Issued</span>
                                        <strong>
                                            {formatDate(agreement.issuedAt)}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Due</span>
                                        <strong>
                                            {formatDate(agreement.dueDate)}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Received at centre</span>
                                        <strong>
                                            {formatDate(agreement.receivedAt)}
                                        </strong>
                                    </div>

                                    {agreement.customer?.email && (
                                        <div>
                                            <span>Customer email</span>
                                            <strong>
                                                {agreement.customer.email}
                                            </strong>
                                        </div>
                                    )}
                                </div>

                                {agreement.lendingTerms && (
                                    <div className="f4-record-note">
                                        <span>Lending terms</span>
                                        <p>{agreement.lendingTerms}</p>
                                    </div>
                                )}

                                {agreement.handoverCondition && (
                                    <div className="f4-record-note">
                                        <span>Handover condition</span>
                                        <p>
                                            {
                                                agreement.handoverCondition
                                                    .condition
                                            }
                                        </p>
                                        <p>
                                            Accessories handed over:{" "}
                                            {agreement.handoverCondition.accessories?.join(
                                                ", "
                                            ) || "None recorded"}
                                        </p>
                                        {agreement.handoverCondition.notes && (
                                            <p>
                                                {
                                                    agreement.handoverCondition
                                                        .notes
                                                }
                                            </p>
                                        )}
                                    </div>
                                )}

                                {agreement.returnCondition && (
                                    <div className="f4-record-note">
                                        <span>Returned condition</span>
                                        <p>
                                            {
                                                agreement.returnCondition
                                                    .condition
                                            }
                                        </p>
                                        <p>
                                            Accessories returned:{" "}
                                            {agreement.returnCondition.accessories?.join(
                                                ", "
                                            ) || "None recorded"}
                                        </p>
                                        {agreement.returnCondition.notes && (
                                            <p>
                                                {
                                                    agreement.returnCondition
                                                        .notes
                                                }
                                            </p>
                                        )}
                                        {agreement.discrepancies && (
                                            <p>
                                                <strong>Discrepancies:</strong>{" "}
                                                {agreement.discrepancies}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {agreement.closedAt && (
                                    <div className="f4-record-note">
                                        <span>Closed</span>
                                        <p>
                                            {formatDate(agreement.closedAt)}
                                        </p>
                                    </div>
                                )}

                                {agreement.inspectionHistory?.length > 0 && (
                                    <details className="f4-inspection-history">
                                        <summary>
                                            Inspection history (
                                            {
                                                agreement.inspectionHistory
                                                    .length
                                            }
                                            )
                                        </summary>

                                        <div className="f4-inspection-history-list">
                                            {agreement.inspectionHistory.map(
                                                (entry, index) => (
                                                    <article
                                                        className="f4-inspection-entry"
                                                        key={
                                                            entry._id || index
                                                        }
                                                    >
                                                        <div className="f4-inspection-entry-heading">
                                                            <strong>
                                                                Inspection{" "}
                                                                {index + 1}
                                                            </strong>

                                                            <span
                                                                className={`repair-status ${
                                                                    entry.accepted
                                                                        ? "repair-status--approved"
                                                                        : "repair-status--pending"
                                                                }`}
                                                            >
                                                                {entry.accepted
                                                                    ? "Accepted"
                                                                    : "Not accepted"}
                                                            </span>
                                                        </div>

                                                        <span className="f4-table-secondary">
                                                            {formatDate(
                                                                entry.inspectedAt
                                                            )}
                                                        </span>

                                                        <p>
                                                            <strong>
                                                                Condition:
                                                            </strong>{" "}
                                                            {
                                                                entry.condition
                                                                    ?.condition
                                                            }
                                                        </p>

                                                        <p>
                                                            <strong>
                                                                Accessories:
                                                            </strong>{" "}
                                                            {entry.condition?.accessories?.join(
                                                                ", "
                                                            ) || "None recorded"}
                                                        </p>

                                                        {entry.condition
                                                            ?.notes && (
                                                            <p>
                                                                {
                                                                    entry
                                                                        .condition
                                                                        .notes
                                                                }
                                                            </p>
                                                        )}

                                                        {entry.discrepancies && (
                                                            <p>
                                                                <strong>
                                                                    Findings:
                                                                </strong>{" "}
                                                                {
                                                                    entry.discrepancies
                                                                }
                                                            </p>
                                                        )}
                                                    </article>
                                                )
                                            )}
                                        </div>
                                    </details>
                                )}

                                {agreement.status === "Reserved" && (
                                    <div className="f4-record-actions">
                                        <button
                                            type="button"
                                            className="repair-primary-btn"
                                            disabled={!canIssue}
                                            onClick={() => {
                                                setNotice("");
                                                setIssuing(agreement);
                                            }}
                                        >
                                            Issue device
                                        </button>

                                        {!canIssue && (
                                            <span className="f4-action-hint">
                                                The device is not currently
                                                reserved under this agreement.
                                                Refresh to check its latest
                                                status.
                                            </span>
                                        )}
                                    </div>
                                )}

                                {["Issued", "ReturnRequested"].includes(
                                    agreement.status
                                ) && (
                                    <div className="f4-record-actions">
                                        <button
                                            type="button"
                                            className="repair-primary-btn"
                                            disabled={!canReceive}
                                            onClick={() => {
                                                setNotice("");
                                                setReturnAction({
                                                    mode: "receive",
                                                    agreement,
                                                });
                                            }}
                                        >
                                            Receive at centre
                                        </button>

                                        {!canReceive && (
                                            <span className="f4-action-hint">
                                                The device is not currently
                                                issued under this agreement.
                                                Refresh to check its latest
                                                status.
                                            </span>
                                        )}
                                    </div>
                                )}

                                {agreement.status ===
                                    "AwaitingInspection" && (
                                    <div className="f4-record-actions">
                                        <button
                                            type="button"
                                            className="repair-primary-btn"
                                            disabled={!canInspect}
                                            onClick={() => {
                                                setNotice("");
                                                setReturnAction({
                                                    mode: "inspect",
                                                    agreement,
                                                });
                                            }}
                                        >
                                            Inspect return
                                        </button>

                                        {!canInspect && (
                                            <span className="f4-action-hint">
                                                The device must be received and
                                                linked to this agreement before
                                                inspection.
                                            </span>
                                        )}
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}

            {!error && (
                <div className="f4-pagination">
                    <span>
                        {total} agreement(s) · Page {page} of {pageCount}
                    </span>

                    <div>
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={loading || page <= 1}
                            onClick={() =>
                                setPage((value) => value - 1)
                            }
                        >
                            Previous
                        </button>

                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={loading || page >= pageCount}
                            onClick={() =>
                                setPage((value) => value + 1)
                            }
                        >
                            Next
                        </button>
                    </div>
                </div>
            )}

            {issuing && (
                <LoanIssueDialog
                    key={issuing._id}
                    agreement={issuing}
                    onConfirm={confirmIssue}
                    onClose={() => setIssuing(null)}
                />
            )}

            {returnAction?.mode === "receive" && (
                <LoanReceiptDialog
                    key={`${returnAction.agreement._id}-receive`}
                    agreement={returnAction.agreement}
                    onConfirm={() => confirmReturn()}
                    onClose={() => setReturnAction(null)}
                />
            )}

            {returnAction?.mode === "inspect" && (
                <LoanInspectionDialog
                    key={`${returnAction.agreement._id}-inspect`}
                    agreement={returnAction.agreement}
                    onConfirm={confirmReturn}
                    onClose={() => setReturnAction(null)}
                />
            )}
        </section>
    );
}

export default LoanAgreementManagement;