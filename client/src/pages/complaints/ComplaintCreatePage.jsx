import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { caseRequest as api } from "../../services/intakeService";
import { getInvoices } from "../../services/invoicingService";
import { createComplaint } from "../../services/complaintService";
import { getSession } from "../../utils/authSession";
import "../../styles/repair-warranty.css";
import "../../styles/complaints.css";

const CATEGORIES = [
    "Service Delay",
    "Agreed Work",
    "Invoice Charge",
    "Other",
];

const ALLOWED_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
];

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_FILES = 3;

function getArray(response, keys) {
    if (Array.isArray(response)) return response;

    for (const key of keys) {
        if (Array.isArray(response?.[key])) return response[key];
        if (Array.isArray(response?.data?.[key])) return response.data[key];
    }

    if (Array.isArray(response?.data)) return response.data;

    return [];
}

function getId(item) {
    return item?._id || item?.id || "";
}

function getCaseLabel(item) {
    const number =
        item?.caseNumber ||
        item?.repairCaseNumber ||
        item?.referenceNumber ||
        getId(item);

    const device = [
        item?.device?.brand,
        item?.device?.model,
        item?.deviceBrand,
        item?.deviceModel,
    ].filter(Boolean).join(" ");

    return device ? `${number} — ${device}` : number;
}

function getInvoiceLabel(invoice) {
    const number =
        invoice?.invoiceNumber ||
        invoice?.invoiceNo ||
        getId(invoice);

    const amount =
        invoice?.outstandingPaisa ??
        invoice?.totalPaisa ??
        invoice?.totalAmountPaisa;

    const amountLabel = Number.isFinite(Number(amount))
        ? ` — BDT ${(Number(amount) / 100).toLocaleString("en-BD", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`
        : "";

    return `${number}${amountLabel}`;
}

export default function ComplaintCreatePage({
    isModal = false,
    onClose,
    onCreated,
}) {
    const navigate = useNavigate();
    const role = getSession()?.user?.role;

    const [cases, setCases] = useState([]);
    const [invoices, setInvoices] = useState([]);
    const [loadingCases, setLoadingCases] = useState(true);
    const [loadingInvoices, setLoadingInvoices] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const [repairCase, setRepairCase] = useState("");
    const [category, setCategory] = useState("");
    const [invoice, setInvoice] = useState("");
    const [subject, setSubject] = useState("");
    const [description, setDescription] = useState("");
    const [evidence, setEvidence] = useState([]);
    const [error, setError] = useState("");

    const isInvoiceCharge = category === "Invoice Charge";

    const selectedCase = useMemo(
        () => cases.find((item) => getId(item) === repairCase),
        [cases, repairCase]
    );

    useEffect(() => {
        let active = true;

        async function loadCases() {
            setLoadingCases(true);
            setError("");

            try {
                const response = await api("/cases");

                if (active) {
                    setCases(getArray(response, ["cases", "repairCases"]));
                }
            } catch (err) {
                if (active) {
                    setError(err?.message || "Unable to load your repair cases.");
                }
            } finally {
                if (active) setLoadingCases(false);
            }
        }

        loadCases();

        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        let active = true;

        if (!isInvoiceCharge) {
            return undefined;
        }

        async function loadInvoices() {
            setLoadingInvoices(true);
            setError("");

            try {
                const response = await getInvoices();

                if (active) {
                    setInvoices(getArray(response, ["invoices", "records"]));
                }
            } catch (err) {
                if (active) {
                    setError(err?.message || "Unable to load your invoices.");
                }
            } finally {
                if (active) setLoadingInvoices(false);
            }
        }

        loadInvoices();

        return () => {
            active = false;
        };
    }, [isInvoiceCharge]);

    const handleEvidenceChange = (event) => {
        const files = Array.from(event.target.files || []);
        setError("");

        if (files.length > MAX_FILES) {
            setError("You can attach a maximum of 3 evidence files.");
            event.target.value = "";
            setEvidence([]);
            return;
        }

        const invalidFile = files.find(
            (file) =>
                !ALLOWED_TYPES.includes(file.type) ||
                file.size > MAX_FILE_SIZE
        );

        if (invalidFile) {
            setError(
                !ALLOWED_TYPES.includes(invalidFile.type)
                    ? `${invalidFile.name} has an unsupported file type.`
                    : `${invalidFile.name} exceeds the 5 MB file-size limit.`
            );
            event.target.value = "";
            setEvidence([]);
            return;
        }

        setEvidence(files);
    };

    const removeEvidence = (index) => {
        setEvidence((current) =>
            current.filter((_, fileIndex) => fileIndex !== index)
        );
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (
            !repairCase ||
            !category ||
            !subject.trim() ||
            !description.trim()
        ) {
            setError("Please complete all required fields.");
            return;
        }

        if (subject.trim().length < 5 || subject.trim().length > 150) {
            setError("The subject must be between 5 and 150 characters.");
            return;
        }

        if (
            description.trim().length < 10 ||
            description.trim().length > 5000
        ) {
            setError("The description must be between 10 and 5000 characters.");
            return;
        }

        if (isInvoiceCharge && !invoice) {
            setError("Please select the invoice related to this dispute.");
            return;
        }

        setSubmitting(true);

        try {
            const complaintData = {
                repairCase,
                category,
                subject: subject.trim(),
                description: description.trim(),
                ...(isInvoiceCharge ? { invoice } : {}),
            };

            const response = await createComplaint(complaintData, evidence);

            const complaintId =
                response?.complaint?._id ||
                response?.data?.complaint?._id;

            if (isModal) {
                if (onCreated) {
                    await onCreated(complaintId);
                } else if (onClose) {
                    onClose();
                }
            } else if (complaintId) {
                navigate(`/complaints/${complaintId}`, {
                    replace: true,
                    state: {
                        successMessage: "Your complaint was submitted successfully.",
                    },
                });
            } else {
                navigate("/complaints", {
                    replace: true,
                    state: {
                        successMessage: "Your complaint was submitted successfully.",
                    },
                });
            }
        } catch (err) {
            setError(
                err?.message ||
                "Unable to submit your complaint. Please try again."
            );
        } finally {
            setSubmitting(false);
        }
    };

    if (role !== "Customer") {
        return (
            <div className={isModal ? "warranty-modal-backdrop" : "f14-page repair-page"}>
                <div className={isModal ? "warranty-modal" : ""}>
                    <div className="repair-alert" role="alert">
                        Only customers can submit complaints.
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
                        <Link to="/complaints" className="warranty-secondary-button">
                            Return to Complaints
                        </Link>
                    )}
                </div>
            </div>
        );
    }

    const formContent = (
        <form id="f14-complaint-form" className="f14-form warranty-modal-form" onSubmit={handleSubmit}>
            <div className="warranty-modal-section">
                <div className="f14-form-field warranty-field">
                    <label htmlFor="f14-repair-case">
                        Related Repair Case <span className="f14-required">*</span>
                    </label>

                    <select
                        id="f14-repair-case"
                        value={repairCase}
                        onChange={(event) => setRepairCase(event.target.value)}
                        required
                        disabled={loadingCases || submitting}
                    >
                        <option value="">
                            {loadingCases
                                ? "Loading your repair cases..."
                                : "Select a repair case"}
                        </option>

                        {cases.map((item) => (
                            <option key={getId(item)} value={getId(item)}>
                                {getCaseLabel(item)}
                            </option>
                        ))}
                    </select>

                    {!loadingCases && cases.length === 0 && (
                        <small>No repair cases are available for your account.</small>
                    )}
                </div>

                {selectedCase && (
                    <div className="f14-selected-case warranty-information-box">
                        <strong>Selected repair case</strong>
                        <span>{getCaseLabel(selectedCase)}</span>
                    </div>
                )}

                <div className="f14-form-field warranty-field">
                    <label htmlFor="f14-category">
                        Complaint Category <span className="f14-required">*</span>
                    </label>

                    <select
                        id="f14-category"
                        value={category}
                        onChange={(event) => {
                            const next = event.target.value;
                            setCategory(next);
                            if (next !== "Invoice Charge") {
                                setInvoice("");
                                setInvoices([]);
                            } else {
                                setLoadingInvoices(true);
                                setError("");
                            }
                        }}
                        required
                        disabled={submitting}
                    >
                        <option value="">Select a category</option>
                        {CATEGORIES.map((item) => (
                            <option key={item} value={item}>
                                {item}
                            </option>
                        ))}
                    </select>
                </div>

                {isInvoiceCharge && (
                    <div className="f14-form-field warranty-field">
                        <label htmlFor="f14-invoice">
                            Related Invoice <span className="f14-required">*</span>
                        </label>

                        <select
                            id="f14-invoice"
                            value={invoice}
                            onChange={(event) => setInvoice(event.target.value)}
                            required
                            disabled={loadingInvoices || submitting}
                        >
                            <option value="">
                                {loadingInvoices
                                    ? "Loading your invoices..."
                                    : "Select an invoice"}
                            </option>

                            {invoices.map((item) => (
                                <option key={getId(item)} value={getId(item)}>
                                    {getInvoiceLabel(item)}
                                </option>
                            ))}
                        </select>

                        {!loadingInvoices && invoices.length === 0 && (
                            <small>
                                No invoices are available. An invoice is required
                                for this complaint category.
                            </small>
                        )}
                    </div>
                )}

                <div className="f14-form-field warranty-field">
                    <label htmlFor="f14-subject">
                        Subject <span className="f14-required">*</span>
                    </label>

                    <input
                        id="f14-subject"
                        type="text"
                        minLength={5}
                        maxLength={150}
                        value={subject}
                        onChange={(event) => setSubject(event.target.value)}
                        placeholder="Briefly describe your concern"
                        required
                        disabled={submitting}
                    />

                    <small>{subject.length}/150 characters</small>
                </div>

                <div className="f14-form-field warranty-field">
                    <label htmlFor="f14-description">
                        Complaint Description <span className="f14-required">*</span>
                    </label>

                    <textarea
                        id="f14-description"
                        rows={6}
                        minLength={10}
                        maxLength={5000}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="Explain the issue, including relevant dates and details..."
                        required
                        disabled={submitting}
                    />

                    <small>{description.length}/5000 characters</small>
                </div>

                <div className="f14-form-field warranty-field">
                    <label htmlFor="f14-evidence">
                        Supporting Evidence
                    </label>

                    <input
                        id="f14-evidence"
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                        multiple
                        onChange={handleEvidenceChange}
                        disabled={submitting}
                    />

                    <small>
                        Optional. Maximum 3 files, 5 MB each. Accepted formats:
                        JPEG, PNG, WebP, PDF.
                    </small>

                    {evidence.length > 0 && (
                        <ul className="f14-file-list">
                            {evidence.map((file, index) => (
                                <li key={`${file.name}-${file.lastModified}`}>
                                    <span>
                                        {file.name} (
                                        {(file.size / (1024 * 1024)).toFixed(2)} MB)
                                    </span>

                                    <button
                                        type="button"
                                        onClick={() => removeEvidence(index)}
                                        disabled={submitting}
                                        aria-label={`Remove ${file.name}`}
                                    >
                                        Remove
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            {error && (
                <div className="warranty-alert warranty-alert-error" role="alert">
                    {error}
                </div>
            )}
        </form>
    );

    if (isModal) {
        return (
            <div
                className="warranty-modal-backdrop f14-modal-backdrop"
                role="presentation"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !submitting) {
                        onClose?.();
                    }
                }}
            >
                <section
                    className="warranty-modal f14-create-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="f14-create-modal-title"
                >
                    <header className="warranty-modal-header">
                        <div>
                            <p className="warranty-modal-eyebrow">
                                CUSTOMER SUPPORT
                            </p>
                            <h2 id="f14-create-modal-title">
                                Submit a Complaint
                            </h2>
                            <p>
                                Tell us what happened. Our service team will review
                                your complaint and keep you updated.
                            </p>
                        </div>

                        <button
                            type="button"
                            className="warranty-modal-close"
                            onClick={onClose}
                            disabled={submitting}
                            aria-label="Close complaint form"
                        >
                            ×
                        </button>
                    </header>

                    <div className="warranty-modal-body">
                        <div className="f14-create-form-card">
                            <div className="warranty-modal-section">
                                <h3>Complaint Information</h3>
                                <p>
                                    Fields marked with{" "}
                                    <span className="f14-required">*</span> are required.
                                </p>
                            </div>

                            {formContent}
                        </div>
                    </div>

                    <footer className="warranty-modal-footer f14-create-modal-footer">
                        <button
                            type="button"
                            className="warranty-secondary-button"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            form="f14-complaint-form"
                            className="warranty-primary-action"
                            disabled={
                                submitting ||
                                loadingCases ||
                                cases.length === 0 ||
                                (isInvoiceCharge &&
                                    (loadingInvoices || invoices.length === 0))
                            }
                        >
                            {submitting ? "Submitting..." : "Submit Complaint"}
                        </button>
                    </footer>
                </section>
            </div>
        );
    }

    return (
        <div className="farah-intake admin-intake repair-page f14-page">
            <header className="intake-page-header">
                <div>
                    <p className="intake-eyebrow">CUSTOMER SUPPORT</p>
                    <h1>Submit a Complaint</h1>
                    <p>
                        Tell us what happened. Our service team will review
                        your complaint and keep you updated.
                    </p>
                </div>

                <Link to="/complaints" className="repair-refresh-btn">
                    Back to Complaints
                </Link>
            </header>

            <section className="intake-section f14-form-section">
                <div className="intake-section-heading">
                    <div>
                        <h2>Complaint Information</h2>
                        <p>
                            Fields marked with <span className="f14-required">*</span>
                            {" "}are required.
                        </p>
                    </div>
                </div>

                {formContent}

                <div className="f14-standalone-actions">
                    <Link to="/complaints" className="warranty-secondary-button">
                        Cancel
                    </Link>
                    <button
                        type="submit"
                        form="f14-complaint-form"
                        className="warranty-primary-action"
                        disabled={
                            submitting ||
                            loadingCases ||
                            cases.length === 0 ||
                            (isInvoiceCharge &&
                                (loadingInvoices || invoices.length === 0))
                        }
                    >
                        {submitting ? "Submitting..." : "Submit Complaint"}
                    </button>
                </div>
            </section>
        </div>
    );
}