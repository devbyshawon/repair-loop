import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { getSession } from "../../utils/authSession";
import {
    getComplaintById,
    getComplaintEvidence,
    updateComplaintReview,
    submitCustomerResponse,
    resolveComplaint,
} from "../../services/complaintService";
import "../../styles/invoicing.css";
import "../../styles/f7-rebuild.css";
import "../../styles/complaints.css";
import BillingCorrectionPanel from "./BillingCorrectionPanel";

const STAFF_ROLES = ["Manager", "Admin"];

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function statusClass(status) {
    return `f14-status-${String(status || "")
        .toLowerCase()
        .replace(/\s+/g, "-")}`;
}

function actorLabel(activity) {
    return (
        activity?.actorName ||
        activity?.actor?.fullName ||
        activity?.actor?.name ||
        activity?.actor?.email ||
        activity?.actorRole ||
        "RepairLoop"
    );
}

function repairCaseLabel(repairCase) {
    if (!repairCase) return "—";

    return (
        repairCase.caseNumber ||
        repairCase.repairCaseNumber ||
        repairCase._id ||
        "Repair case"
    );
}

export default function ComplaintDetailsPage({
    complaintId,
    isModal = false,
    onClose,
    onUpdated,
}) {
    const { id: routeId } = useParams();
    const location = useLocation();
    const id = complaintId || routeId;

    const user = getSession()?.user || {};
    const role = user.role;
    const isCustomer = role === "Customer";
    const isStaff = STAFF_ROLES.includes(role);

    const [complaint, setComplaint] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState(
        isModal ? "" : location.state?.successMessage || ""
    );
    const [saving, setSaving] = useState(false);

    const [reviewStatus, setReviewStatus] = useState("Under Review");
    const [findings, setFindings] = useState("");
    const [customerMessage, setCustomerMessage] = useState("");
    const [customerResponse, setCustomerResponse] = useState("");

    const [decision, setDecision] = useState("Resolved");
    const [resolutionFindings, setResolutionFindings] = useState("");
    const [correctiveAction, setCorrectiveAction] = useState("");

    const loadComplaint = useCallback(async () => {
        if (!id) {
            setError("Complaint reference is missing.");
            setLoading(false);
            return;
        }

        setLoading(true);
        setError("");

        try {
            const response = await getComplaintById(id);
            const record =
                response?.complaint ||
                response?.data?.complaint;

            if (!record) {
                throw new Error("Complaint information was not returned.");
            }

            setComplaint(record);
            setFindings(record.resolution?.findings || "");
            setResolutionFindings(record.resolution?.findings || "");
            setCorrectiveAction(record.resolution?.correctiveAction || "");
        } catch (err) {
            setError(err?.message || "Unable to load this complaint.");
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        loadComplaint();
    }, [loadComplaint]);

    const reloadAfterAction = async () => {
        await loadComplaint();
        if (onUpdated) await onUpdated();
    };

    const handleReview = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setNotice("");

        try {
            const payload = {
                status: reviewStatus,
                findings: findings.trim(),
                ...(reviewStatus === "Awaiting Customer"
                    ? { customerMessage: customerMessage.trim() }
                    : {}),
            };

            await updateComplaintReview(id, payload);
            setNotice("Investigation update saved.");
            await reloadAfterAction();
        } catch (err) {
            setError(err?.message || "Unable to update the investigation.");
        } finally {
            setSaving(false);
        }
    };

    const handleCustomerResponse = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setNotice("");

        try {
            await submitCustomerResponse(id, customerResponse.trim());
            setCustomerResponse("");
            setNotice("Your response has been submitted.");
            await reloadAfterAction();
        } catch (err) {
            setError(err?.message || "Unable to submit your response.");
        } finally {
            setSaving(false);
        }
    };

    const handleResolution = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setNotice("");

        try {
            await resolveComplaint(id, {
                decision,
                response: resolutionFindings.trim(),
                findings: findings.trim(),
                correctiveAction: correctiveAction.trim(),
            });

            setNotice(
                decision === "Resolved"
                    ? "Complaint resolved successfully."
                    : "Complaint rejected."
            );

            await reloadAfterAction();
        } catch (err) {
            setError(err?.message || "Unable to save the resolution.");
        } finally {
            setSaving(false);
        }
    };

    const handleEvidenceOpen = async (evidenceItem) => {
        try {
            const response = await getComplaintEvidence(id, evidenceItem._id);

            const blob =
                response instanceof Blob
                    ? response
                    : response?.data instanceof Blob
                        ? response.data
                        : null;

            if (!blob) {
                throw new Error("Evidence file could not be opened.");
            }

            const url = URL.createObjectURL(blob);
            const opened = window.open(url, "_blank", "noopener,noreferrer");

            if (!opened) {
                const link = document.createElement("a");
                link.href = url;
                link.download =
                    evidenceItem.filename || "complaint-evidence";
                document.body.appendChild(link);
                link.click();
                link.remove();
            }

            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err) {
            setError(err?.message || "Unable to open the evidence file.");
        }
    };

    const closeButton = isModal ? (
        <button
            type="button"
            className="warranty-modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close complaint details"
        >
            ×
        </button>
    ) : (
        <Link to="/complaints" className="repair-refresh-btn">
            Back to Complaints
        </Link>
    );

    if (loading) {
        const loadingContent = (
            <div className="warranty-loading">
                <span className="warranty-loader" />
                Loading complaint details…
            </div>
        );

        return isModal ? (
            <div className="warranty-modal-backdrop f14-modal-backdrop">
                <section
                    className="warranty-modal f14-details-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="f14-details-title"
                >
                    <header className="warranty-modal-header">
                        <div>
                            <p className="warranty-modal-eyebrow">
                                COMPLAINT RECORD
                            </p>
                            <h2 id="f14-details-title">Complaint Details</h2>
                        </div>
                        {closeButton}
                    </header>
                    <div className="warranty-modal-body">{loadingContent}</div>
                </section>
            </div>
        ) : (
            <div className="f14-page repair-page">{loadingContent}</div>
        );
    }

    if (error && !complaint) {
        const errorContent = (
            <>
                <div className="warranty-alert warranty-alert-error" role="alert">
                    {error}
                </div>
                {isModal ? (
                    <button
                        type="button"
                        className="warranty-secondary-button"
                        onClick={onClose}
                    >
                        Close
                    </button>
                ) : (
                    <Link to="/complaints" className="repair-table-action">
                        Back to Complaints
                    </Link>
                )}
            </>
        );

        return isModal ? (
            <div className="warranty-modal-backdrop f14-modal-backdrop">
                <section
                    className="warranty-modal f14-details-modal"
                    role="dialog"
                    aria-modal="true"
                >
                    <header className="warranty-modal-header">
                        <div>
                            <p className="warranty-modal-eyebrow">
                                COMPLAINT RECORD
                            </p>
                            <h2>Complaint Details</h2>
                        </div>
                        {closeButton}
                    </header>
                    <div className="warranty-modal-body">{errorContent}</div>
                </section>
            </div>
        ) : (
            <div className="f14-page repair-page">{errorContent}</div>
        );
    }

    if (!complaint) return null;

    const canRespond =
        isCustomer && complaint.status === "Awaiting Customer";

    const canInvestigate =
        isStaff &&
        ["Submitted", "Under Review"].includes(complaint.status);

    const canResolve =
        isStaff &&
        ["Under Review", "Awaiting Customer"].includes(complaint.status);

    const evidence = complaint.evidence || [];
    const activity = [...(complaint.activity || [])].sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );

    const detailsContent = (
        <>
            {notice && (
                <div className="warranty-alert warranty-alert-info" role="status">
                    {notice}
                </div>
            )}

            {error && (
                <div className="warranty-alert warranty-alert-error" role="alert">
                    {error}
                </div>
            )}

            <section className="warranty-detail-section f14-detail-card">
                <div className="warranty-detail-section-heading f14-detail-heading">
                    <div>
                        <p className="warranty-modal-eyebrow">
                            COMPLAINT REFERENCE
                        </p>
                        <h3>{complaint.complaintNumber}</h3>
                        <p>{complaint.subject}</p>
                    </div>

                    <span className={`warranty-status ${statusClass(complaint.status)}`}>
                        {complaint.status}
                    </span>
                </div>

                <div className="warranty-detail-grid f14-detail-grid">
                    <div>
                        <span>Category</span>
                        <strong>{complaint.category}</strong>
                    </div>

                    <div>
                        <span>Submitted</span>
                        <strong>{formatDate(complaint.createdAt)}</strong>
                    </div>

                    <div>
                        <span>Repair Case</span>
                        <strong>{repairCaseLabel(complaint.repairCase)}</strong>
                    </div>

                    <div>
                        <span>Customer</span>
                        <strong>
                            {complaint.customer?.fullName ||
                                complaint.customer?.name ||
                                complaint.customer?.email ||
                                "Customer"}
                        </strong>
                    </div>

                    <div>
                        <span>Related Invoice</span>
                        <strong>
                            {complaint.invoice?.invoiceNumber ||
                                (complaint.invoice
                                    ? "Linked invoice"
                                    : "Not applicable")}
                        </strong>
                    </div>

                    <div>
                        <span>Last Updated</span>
                        <strong>{formatDate(complaint.updatedAt)}</strong>
                    </div>
                </div>

                <div className="f14-description warranty-information-box">
                    <h4>Complaint Description</h4>
                    <p>{complaint.description}</p>
                </div>
            </section>

            <section className="warranty-detail-section">
                <div className="warranty-detail-section-heading">
                    <div>
                        <h3>Supporting Evidence</h3>
                        <p>Files submitted with this complaint.</p>
                    </div>
                    <span className="repair-record-count">
                        {evidence.length} files
                    </span>
                </div>

                {evidence.length === 0 ? (
                    <p className="f14-muted">
                        No supporting evidence was attached.
                    </p>
                ) : (
                    <div className="f14-evidence-list">
                        {evidence.map((file) => (
                            <div className="f14-evidence-item" key={file._id}>
                                <div>
                                    <strong>{file.filename}</strong>
                                    <span>
                                        {file.mimeType} ·{" "}
                                        {(Number(file.size || 0) / (1024 * 1024)).toFixed(2)} MB
                                    </span>
                                </div>

                                <button
                                    type="button"
                                    className="warranty-view-details"
                                    onClick={() => handleEvidenceOpen(file)}
                                >
                                    Open File
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {complaint.resolution?.decision && (
                <section className="warranty-detail-section">
                    <div className="warranty-detail-section-heading">
                        <div>
                            <h3>Resolution</h3>
                            <p>Final decision recorded by the service team.</p>
                        </div>
                        <span
                            className={`warranty-status ${statusClass(
                                complaint.resolution.decision
                            )}`}
                        >
                            {complaint.resolution.decision}
                        </span>
                    </div>

                    <div className="f14-description warranty-information-box">
                        <h4>Findings</h4>
                        <p>
                            {complaint.resolution.findings ||
                                "No findings provided."}
                        </p>

                        <h4>Corrective Action</h4>
                        <p>
                            {complaint.resolution.correctiveAction ||
                                "No corrective action recorded."}
                        </p>

                        <p className="f14-muted">
                            Recorded: {formatDate(complaint.resolution.resolvedAt)}
                        </p>
                    </div>
                </section>
            )}

            {canRespond && (
                <section className="warranty-detail-section">
                    <div className="warranty-detail-section-heading">
                        <div>
                            <h3>Additional Information Requested</h3>
                            <p>
                                The service team needs more information before continuing.
                            </p>
                        </div>
                    </div>

                    <form
                        className="f14-form warranty-modal-form"
                        onSubmit={handleCustomerResponse}
                    >
                        <div className="f14-request-message warranty-information-box">
                            {complaint.activity
                                ?.filter(
                                    (item) =>
                                        item.action === "Information Requested"
                                )
                                .slice(-1)
                                .map((item) => item.note)[0] ||
                                "Please provide the additional information requested by the service team."}
                        </div>

                        <div className="f14-form-field warranty-field">
                            <label htmlFor="f14-customer-response">
                                Your Response
                            </label>
                            <textarea
                                id="f14-customer-response"
                                rows={5}
                                maxLength={4000}
                                minLength={1}
                                required
                                value={customerResponse}
                                onChange={(event) =>
                                    setCustomerResponse(event.target.value)
                                }
                                placeholder="Enter the additional information..."
                                disabled={saving}
                            />
                            <small>{customerResponse.length}/4000 characters</small>
                        </div>

                        <div className="warranty-modal-actions">
                            <button
                                type="submit"
                                className="warranty-primary-action"
                                disabled={saving || !customerResponse.trim()}
                            >
                                {saving ? "Submitting..." : "Submit Response"}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {canInvestigate && (
                <section className="warranty-detail-section">
                    <div className="warranty-detail-section-heading">
                        <div>
                            <h3>Investigation Update</h3>
                            <p>
                                Record findings and update the complaint workflow.
                            </p>
                        </div>
                    </div>

                    <form
                        className="f14-form warranty-modal-form"
                        onSubmit={handleReview}
                    >
                        <div className="f14-form-field warranty-field">
                            <label htmlFor="f14-review-status">Next Status</label>
                            <select
                                id="f14-review-status"
                                value={reviewStatus}
                                onChange={(event) =>
                                    setReviewStatus(event.target.value)
                                }
                                disabled={saving}
                            >
                                <option value="Under Review">Under Review</option>
                                <option value="Awaiting Customer">
                                    Awaiting Customer
                                </option>
                            </select>
                        </div>

                        <div className="f14-form-field warranty-field">
                            <label htmlFor="f14-findings">
                                Investigation Findings
                            </label>
                            <textarea
                                id="f14-findings"
                                rows={5}
                                maxLength={8000}
                                value={findings}
                                onChange={(event) =>
                                    setFindings(event.target.value)
                                }
                                placeholder="Record investigation findings..."
                                disabled={saving}
                            />
                            <small>{findings.length}/8000 characters</small>
                        </div>

                        {reviewStatus === "Awaiting Customer" && (
                            <div className="f14-form-field warranty-field">
                                <label htmlFor="f14-customer-message">
                                    Message to Customer
                                </label>
                                <textarea
                                    id="f14-customer-message"
                                    rows={4}
                                    maxLength={4000}
                                    minLength={1}
                                    required
                                    value={customerMessage}
                                    onChange={(event) =>
                                        setCustomerMessage(event.target.value)
                                    }
                                    placeholder="Explain what additional information is needed..."
                                    disabled={saving}
                                />
                            </div>
                        )}

                        <div className="warranty-modal-actions">
                            <button
                                type="submit"
                                className="warranty-primary-action"
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : "Save Investigation Update"}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {canResolve && (
                <section className="warranty-detail-section">
                    <div className="warranty-detail-section-heading">
                        <div>
                            <h3>Resolve Complaint</h3>
                            <p>
                                Record the final decision and corrective action.
                            </p>
                        </div>
                    </div>

                    <form
                        className="f14-form warranty-modal-form"
                        onSubmit={handleResolution}
                    >
                        <div className="f14-form-field warranty-field">
                            <label htmlFor="f14-decision">Decision</label>
                            <select
                                id="f14-decision"
                                value={decision}
                                onChange={(event) =>
                                    setDecision(event.target.value)
                                }
                                disabled={saving}
                            >
                                <option value="Resolved">
                                    Resolve Complaint
                                </option>
                                <option value="Rejected">
                                    Reject Complaint
                                </option>
                            </select>
                        </div>

                        <div className="f14-form-field warranty-field">
                            <label htmlFor="f14-resolution-findings">
                                Final Response / Findings
                            </label>
                            <textarea
                                id="f14-resolution-findings"
                                rows={5}
                                maxLength={8000}
                                minLength={1}
                                required
                                value={resolutionFindings}
                                onChange={(event) =>
                                    setResolutionFindings(event.target.value)
                                }
                                placeholder="Explain the decision and outcome..."
                                disabled={saving}
                            />
                        </div>

                        <div className="f14-form-field warranty-field">
                            <label htmlFor="f14-corrective-action">
                                Corrective Action
                            </label>
                            <textarea
                                id="f14-corrective-action"
                                rows={4}
                                maxLength={4000}
                                value={correctiveAction}
                                onChange={(event) =>
                                    setCorrectiveAction(event.target.value)
                                }
                                placeholder="Describe any corrective action taken..."
                                disabled={saving}
                            />
                        </div>

                        <div className="warranty-modal-actions">
                            <button
                                type="submit"
                                className="warranty-primary-action"
                                disabled={saving || !resolutionFindings.trim()}
                            >
                                {saving
                                    ? "Saving..."
                                    : decision === "Resolved"
                                        ? "Resolve Complaint"
                                        : "Reject Complaint"}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            <BillingCorrectionPanel
                complaint={complaint}
                onApplied={reloadAfterAction}
            />

            <section className="warranty-detail-section">
                <div className="warranty-detail-section-heading">
                    <div>
                        <h3>Activity Timeline</h3>
                        <p>Chronological history of this complaint.</p>
                    </div>
                    <span className="repair-record-count">
                        {activity.length} activities
                    </span>
                </div>

                {activity.length === 0 ? (
                    <p className="f14-muted">
                        No activity has been recorded.
                    </p>
                ) : (
                    <div className="f14-timeline warranty-history-list">
                        {activity.map((item, index) => (
                            <article
                                className="f14-timeline-item warranty-history-item"
                                key={item._id || index}
                            >
                                <div className="f14-timeline-marker warranty-history-dot" />

                                <div className="f14-timeline-content">
                                    <div className="f14-timeline-heading">
                                        <strong>{item.action}</strong>
                                        <span>{formatDate(item.createdAt)}</span>
                                    </div>

                                    {item.note && <p>{item.note}</p>}

                                    <small>
                                        {actorLabel(item)}
                                        {item.actorRole
                                            ? ` · ${item.actorRole}`
                                            : ""}
                                    </small>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </>
    );

    if (isModal) {
        return (
            <div
                className="warranty-modal-backdrop f14-modal-backdrop"
                role="presentation"
                onMouseDown={(event) => {
                    if (
                        event.target === event.currentTarget &&
                        !saving
                    ) {
                        onClose?.();
                    }
                }}
            >
                <section
                    className="warranty-modal f14-details-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="f14-details-title"
                >
                    <header className="warranty-modal-header">
                        <div>
                            <p className="warranty-modal-eyebrow">
                                {isCustomer
                                    ? "CUSTOMER SUPPORT"
                                    : "SERVICE MANAGEMENT"}
                            </p>
                            <h2 id="f14-details-title">Complaint Details</h2>
                            <p>
                                Review complaint information, evidence, and
                                investigation history.
                            </p>
                        </div>

                        {closeButton}
                    </header>

                    <div className="warranty-modal-body f14-details-body">
                        {detailsContent}
                    </div>

                    <footer className="warranty-modal-footer">
                        <button
                            type="button"
                            className="warranty-secondary-button"
                            onClick={onClose}
                            disabled={saving}
                        >
                            Close
                        </button>
                    </footer>
                </section>
            </div>
        );
    }

    return (
        <div className="farah-intake admin-intake repair-page f7-finance-page f14-page">
            <header className="intake-page-header">
                <div>
                    <p className="intake-eyebrow">
                        {isCustomer ? "CUSTOMER SUPPORT" : "SERVICE MANAGEMENT"}
                    </p>
                    <h1>Complaint Details</h1>
                    <p>
                        Review complaint information, evidence, and investigation history.
                    </p>
                </div>

                {closeButton}
            </header>

            {detailsContent}
        </div>
    );
}