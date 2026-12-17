import { useEffect, useState } from "react";
import { caseRequest as api, casePhoto, } from "../../services/intakeService";
import { getSession } from "../../utils/authSession";
import "../../styles/repairs.css";


const STEPS = [
    "Customer Details",
    "Device Information",
    "Accessories",
    "Issue & Photos",
    "Review & Submit",
];

const emptyForm = {
    customer: { name: "", email: "", phone: "" },
    device: {
        category: "",
        brand: "",
        model: "",
        serialNumber: "",
        accessories: [],
        reportedFaults: "",
        photos: [],
    },
    intake: { method: "Walk-in" },
};

function RepairRequestModal({ user, onClose, onCreated }) {
    const [step, setStep] = useState(0);
    const [form, setForm] = useState(() => ({
        ...emptyForm,
        customer: {
            name: user.fullName || "",
            email: user.email || "",
            phone: user.phone || "",
        },
    }));
    const [accessoriesText, setAccessoriesText] = useState("");
    const [files, setFiles] = useState([]);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const update = (group, field, value) => {
        setForm((previous) => ({
            ...previous,
            [group]: {
                ...previous[group],
                [field]: value,
            },
        }));
    };

    const choosePhotos = (event) => {
        const selected = Array.from(event.target.files || []);
        event.target.value = "";
        setError("");

        const combined = [...files, ...selected];

        if (combined.length > 5) {
            setError("You can attach a maximum of five photos.");
            return;
        }

        if (
            combined.some(
                (file) =>
                    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
            )
        ) {
            setError("Only JPG, PNG, and WebP photos are accepted.");
            return;
        }

        if (
            combined.some((file) => file.size > 5 * 1024 * 1024) ||
            combined.reduce((total, file) => total + file.size, 0) >
                10 * 1024 * 1024
        ) {
            setError("Each photo must be 5 MB or less, with a 10 MB total limit.");
            return;
        }

        setFiles(combined);
    };

    const validateStep = () => {
        if (step === 1) {
            if (
                !form.device.category ||
                !form.device.brand.trim() ||
                !form.device.model.trim()
            ) {
                setError("Please complete the required device information.");
                return false;
            }
        }

        if (step === 3 && !form.device.reportedFaults.trim()) {
            setError("Please describe the issue with your device.");
            return false;
        }

        setError("");
        return true;
    };

    const next = () => {
        if (validateStep()) setStep((current) => Math.min(current + 1, 4));
    };

    const submit = async () => {
        setSaving(true);
        setError("");

        try {
            const accessories = accessoriesText
                .split("\n")
                .map((value) => value.trim())
                .filter(Boolean);

            if (accessories.length > 20) {
                throw new Error("You can add a maximum of 20 accessories.");
            }

            const body = new FormData();

            body.append(
                "case",
                JSON.stringify({
                    ...form,
                    device: {
                        ...form.device,
                        accessories,
                    },
                })
            );

            files.forEach((file) => body.append("photos", file));

            await api("/cases", {
                method: "POST",
                body,
            });

            await onCreated();
        } catch (err) {
            setError(err.message || "Could not submit your repair request.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            className="repair-modal-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) onClose();
            }}
        >
            <section
                className="repair-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="repair-modal-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <h2 id="repair-modal-title">Submit a Repair Request</h2>
                        <p>Provide details about your device and the issue.</p>
                    </div>

                    <button
                        className="repair-modal-close"
                        onClick={onClose}
                        disabled={saving}
                        aria-label="Close modal"
                    >
                        ×
                    </button>
                </header>

                <div className="repair-stepper">
                    {STEPS.map((label, index) => (
                        <div
                            key={label}
                            className={`repair-step ${
                                index === step
                                    ? "current"
                                    : index < step
                                      ? "completed"
                                      : ""
                            }`}
                        >
                            <span>{index < step ? "✓" : index + 1}</span>
                            <small>{label}</small>
                        </div>
                    ))}
                </div>

                <div className="repair-modal-content">
                    {error && <div className="repair-alert">{error}</div>}

                    {step === 0 && (
                        <>
                            <h3>Customer Details</h3>
                            <p>Your signed-in account will be used for this request.</p>
                            <div className="repair-form-grid">
                                <FormField label="Full Name" value={form.customer.name} disabled />
                                <FormField label="Email Address" value={form.customer.email} disabled />
                                <FormField label="Phone Number" value={form.customer.phone} disabled />
                            </div>
                        </>
                    )}

                    {step === 1 && (
                        <>
                            <h3>Device Information</h3>
                            <p>Tell us about the device you want repaired.</p>
                            <div className="repair-form-grid">
                                <FormField
                                    label="Device Category *"
                                    as="select"
                                    value={form.device.category}
                                    onChange={(value) => update("device", "category", value)}
                                    options={["Mobile phone", "Laptop", "Tablet", "Desktop", "Other"]}
                                />
                                <FormField
                                    label="Brand *"
                                    placeholder="Enter device brand"
                                    value={form.device.brand}
                                    onChange={(value) => update("device", "brand", value)}
                                />
                                <FormField
                                    label="Model *"
                                    placeholder="Enter device model"
                                    value={form.device.model}
                                    onChange={(value) => update("device", "model", value)}
                                />
                                <FormField
                                    label="Serial Number"
                                    placeholder="Enter serial number (optional)"
                                    value={form.device.serialNumber}
                                    onChange={(value) => update("device", "serialNumber", value)}
                                />
                            </div>
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <h3>Accessories & Arrival Method</h3>
                            <p>Tell us what you are bringing with your device.</p>
                            <FormField
                                label="Accessories (one per line)"
                                as="textarea"
                                placeholder={"Charger\nUSB cable\nProtective case"}
                                value={accessoriesText}
                                onChange={setAccessoriesText}
                            />
                            <FormField
                                label="How will you submit your device?"
                                as="select"
                                value={form.intake.method}
                                onChange={(value) => update("intake", "method", value)}
                                options={["Walk-in", "Pickup"]}
                            />
                        </>
                    )}

                    {step === 3 && (
                        <>
                            <h3>Condition Photos & Issue Details</h3>
                            <p>Describe the problem and optionally attach photos.</p>
                            <FormField
                                label="Reported Issue *"
                                as="textarea"
                                placeholder="Describe the issue with your device..."
                                value={form.device.reportedFaults}
                                onChange={(value) => update("device", "reportedFaults", value)}
                            />
                            <label className="repair-field">
                                <span>Condition Photos</span>
                                <input
                                    type="file"
                                    multiple
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={choosePhotos}
                                />
                                <small>Maximum five photos, 5 MB each, 10 MB total.</small>
                            </label>
                            {files.map((file, index) => (
                                <div className="repair-file-row" key={`${file.name}-${index}`}>
                                    <span>{file.name}</span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setFiles((previous) =>
                                                previous.filter((_, i) => i !== index)
                                            )
                                        }
                                    >
                                        Remove
                                    </button>
                                </div>
                            ))}
                        </>
                    )}

                    {step === 4 && (
                        <>
                            <h3>Review Your Request</h3>
                            <p>Please check the information before submitting.</p>
                            <div className="repair-review">
                                <h4>Customer</h4>
                                <p>{form.customer.name} · {form.customer.email}</p>
                                <h4>Device</h4>
                                <p>
                                    {form.device.category} · {form.device.brand} {form.device.model}
                                </p>
                                <p>Serial number: {form.device.serialNumber || "Not provided"}</p>
                                <h4>Accessories & Arrival</h4>
                                <p>{accessoriesText || "No accessories listed"}</p>
                                <p>Arrival method: {form.intake.method}</p>
                                <h4>Reported Issue</h4>
                                <p>{form.device.reportedFaults}</p>
                                <h4>Photos</h4>
                                <p>{files.length} photo(s) attached</p>
                            </div>
                        </>
                    )}
                </div>

                <footer className="repair-modal-footer">
                    <button
                        className="repair-secondary-btn"
                        onClick={step === 0 ? onClose : () => setStep((value) => value - 1)}
                        disabled={saving}
                    >
                        {step === 0 ? "Cancel" : "Back"}
                    </button>

                    {step < 4 ? (
                        <button
                            className="repair-primary-btn"
                            onClick={next}
                        >
                            Next
                        </button>
                    ) : (
                        <button
                            className="repair-primary-btn"
                            onClick={submit}
                            disabled={saving}
                        >
                            {saving ? "Submitting..." : "Submit"}
                        </button>
                    )}
                </footer>
            </section>
        </div>
    );
}

function FormField({ label, value, onChange, as = "input", options = [], ...props}) {
    const Component = as;
    return (
        <label className="repair-field">
            <span>{label}</span>
            {as === "select" ? (
                <select
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    {...props}
                >
                    <option value="">Select an option</option>
                    {options.map((option) => (
                        <option key={option} value={option}>
                            {option}
                        </option>
                    ))}
                </select>
            ) : (
                <Component
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    {...props}
                />
            )}
        </label>
    );
}

function formatRepairDate(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString();
}

function formatRepairMoney(value) {
    const amount = Number(value);

    if (!Number.isFinite(amount)) return "—";

    return new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amount);
}

function repairStatusClass(status) {
    return `repair-status--${String(status || "unknown")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}`;
}

function CaseDetailsModal({ caseId, onClose, onUpdated }) {
    const [repairCase, setRepairCase] = useState(null);
    const [photos, setPhotos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [decisionNote, setDecisionNote] = useState("");
    const [decisionBusy, setDecisionBusy] = useState(false);
    const [decisionError, setDecisionError] = useState("");
    const [decisionSuccess, setDecisionSuccess] = useState("");

    useEffect(() => {
        let cancelled = false;
        const objectUrls = [];

        const loadDetails = async () => {
            setLoading(true);
            setError("");
            setPhotos([]);

            try {
                const data = await api(`/cases/${caseId}`);

                if (cancelled) return;

                setRepairCase(data);

                const savedPhotos = data.conditionPhotos || [];

                const loadedPhotos = await Promise.all(
                    savedPhotos.map(async (photo) => {
                        try {
                            const blob = await casePhoto(caseId, photo._id);

                            if (cancelled) return null;

                            const url = URL.createObjectURL(blob);
                            objectUrls.push(url);

                            return {
                                ...photo,
                                url,
                                loadError: false,
                            };
                        } catch {
                            if (cancelled) return null;

                            return {
                                ...photo,
                                url: "",
                                loadError: true,
                            };
                        }
                    })
                );

                if (!cancelled) {
                    setPhotos(loadedPhotos.filter(Boolean));
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err.message || "Could not load repair details.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        loadDetails();

        return () => {
            cancelled = true;
            objectUrls.forEach((url) => URL.revokeObjectURL(url));
        };
    }, [caseId]);

    const quotations = repairCase?.quotations || [];
    const latestQuote = quotations[quotations.length - 1];

    const status = repairCase?.status || "Submitted";

    const canRespond =
        repairCase?.canRespondQuotation === true &&
        latestQuote?.status === "Pending";

    const isLatestQuoteExpired =
        Boolean(latestQuote?.validUntil) &&
        new Date(latestQuote.validUntil).getTime() <= Date.now();

    const submitQuotationDecision = async (decision) => {
        if (!canRespond || !latestQuote || decisionBusy) return;

        setDecisionBusy(true);
        setDecisionError("");
        setDecisionSuccess("");

        try {
            const updatedCase = await api(
                `/cases/${caseId}/quotation/${latestQuote.version}/respond`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        expectedVersion: repairCase.__v,
                        decision,
                        reason: decisionNote.trim(),
                    }),
                }
            );

            setRepairCase(updatedCase);
            setDecisionNote("");

            setDecisionSuccess(
                decision === "Accepted"
                    ? "Quotation accepted successfully. Your decision has been recorded."
                    : "Quotation rejected successfully. Your decision has been recorded."
            );

            if (onUpdated) {
                await onUpdated();
            }
        } catch (err) {
            setDecisionError(
                err.message || "Could not submit your quotation decision."
            );
        } finally {
            setDecisionBusy(false);
        }
    };

    return (
        <div
            className="repair-modal-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                className="repair-modal repair-details-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="repair-details-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">
                            REPAIR REQUEST DETAILS
                        </p>

                        <h2 id="repair-details-title">
                            {repairCase?.caseNumber || "Repair Request"}
                        </h2>

                        <p>
                            Review your submitted repair request and its
                            progress.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-modal-close"
                        onClick={onClose}
                        aria-label="Close details"
                    >
                        ×
                    </button>
                </header>

                <div className="repair-modal-content repair-details-content">
                    {loading ? (
                        <p className="repair-empty">
                            Loading repair details...
                        </p>
                    ) : error ? (
                        <div className="repair-alert" role="alert">
                            {error}
                        </div>
                    ) : repairCase ? (
                        <>
                            <section className="repair-details-overview">
                                <div>
                                    <span className="repair-details-label">
                                        Case Number
                                    </span>
                                    <strong>
                                        {repairCase.caseNumber || "—"}
                                    </strong>
                                </div>

                                <div>
                                    <span className="repair-details-label">
                                        Current Status
                                    </span>
                                    <span
                                        className={`repair-status ${repairStatusClass(
                                            status
                                        )}`}
                                    >
                                        {status}
                                    </span>
                                </div>

                                <div>
                                    <span className="repair-details-label">
                                        Submitted On
                                    </span>
                                    <strong>
                                        {formatRepairDate(
                                            repairCase.createdAt
                                        )}
                                    </strong>
                                </div>

                                <div>
                                    <span className="repair-details-label">
                                        Last Updated
                                    </span>
                                    <strong>
                                        {formatRepairDate(
                                            repairCase.updatedAt
                                        )}
                                    </strong>
                                </div>
                            </section>

                            <div className="repair-details-grid">
                                <section className="repair-details-section">
                                    <h3>Customer Details</h3>

                                    <DetailRow
                                        label="Full Name"
                                        value={repairCase.customer?.name}
                                    />

                                    <DetailRow
                                        label="Email Address"
                                        value={repairCase.customer?.email}
                                    />

                                    <DetailRow
                                        label="Phone Number"
                                        value={repairCase.customer?.phone}
                                    />
                                </section>

                                <section className="repair-details-section">
                                    <h3>Device Information</h3>

                                    <DetailRow
                                        label="Category"
                                        value={repairCase.device?.category}
                                    />

                                    <DetailRow
                                        label="Brand"
                                        value={repairCase.device?.brand}
                                    />

                                    <DetailRow
                                        label="Model"
                                        value={repairCase.device?.model}
                                    />

                                    <DetailRow
                                        label="Serial Number"
                                        value={repairCase.device?.serialNumber}
                                    />
                                </section>

                                <section className="repair-details-section">
                                    <h3>Accessories & Intake</h3>

                                    <DetailRow
                                        label="Accessories"
                                        value={
                                            repairCase.device?.accessories
                                                ?.length
                                                ? repairCase.device.accessories.join(
                                                      ", "
                                                  )
                                                : "No accessories listed"
                                        }
                                    />

                                    <DetailRow
                                        label="Arrival Method"
                                        value={repairCase.intake?.method}
                                    />

                                    <DetailRow
                                        label="Received At"
                                        value={formatRepairDate(
                                            repairCase.intake?.receivedAt
                                        )}
                                    />

                                    <DetailRow
                                        label="Physical Condition"
                                        value={
                                            repairCase.intake?.physicalCondition
                                        }
                                    />
                                </section>

                                <section className="repair-details-section">
                                    <h3>Reported Issue</h3>

                                    <p className="repair-details-description">
                                        {repairCase.device?.reportedFaults ||
                                            "No issue description provided."}
                                    </p>
                                </section>
                            </div>

                            <section className="repair-details-section">
                                <h3>Condition Photos</h3>

                                {photos.length === 0 ? (
                                    <p className="repair-details-muted">
                                        {repairCase.conditionPhotos?.length
                                            ? "The attached photos could not be loaded."
                                            : "No condition photos were attached."}
                                    </p>
                                ) : (
                                    <div className="repair-details-photos">
                                        {photos.map((photo) => (
                                            <div
                                                className="repair-details-photo"
                                                key={photo._id}
                                            >
                                                {photo.url &&
                                                !photo.loadError ? (
                                                    <img
                                                        src={photo.url}
                                                        alt={
                                                            photo.filename ||
                                                            "Repair condition"
                                                        }
                                                        onError={() => {
                                                            setPhotos(
                                                                (previous) =>
                                                                    previous.map(
                                                                        (item) =>
                                                                            item._id ===
                                                                            photo._id
                                                                                ? {
                                                                                      ...item,
                                                                                      loadError: true,
                                                                                  }
                                                                                : item
                                                                    )
                                                            );
                                                        }}
                                                    />
                                                ) : (
                                                    <div className="repair-photo-error">
                                                        Photo unavailable
                                                    </div>
                                                )}

                                                <span>
                                                    {photo.filename ||
                                                        "Condition photo"}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>

                            <section className="repair-details-section">
                                <h3>Quotation History</h3>

                                {!quotations.length ? (
                                    <p className="repair-details-muted">
                                        No quotation has been issued yet.
                                    </p>
                                ) : (
                                    <div className="repair-quotation-list">
                                        {quotations.map((quote) => {
                                            const isLatest =
                                                quote.version ===
                                                latestQuote?.version;

                                            const expired =
                                                quote.status === "Pending" &&
                                                Boolean(quote.validUntil) &&
                                                new Date(
                                                    quote.validUntil
                                                ).getTime() <= Date.now();

                                            return (
                                                <article
                                                    className="repair-quotation-card"
                                                    key={quote.version}
                                                >
                                                    <div className="repair-quotation-heading">
                                                        <div>
                                                            <h4>
                                                                Quotation
                                                                Version{" "}
                                                                {quote.version}
                                                            </h4>

                                                            <span>
                                                                Created{" "}
                                                                {formatRepairDate(
                                                                    quote.createdAt
                                                                )}
                                                            </span>
                                                        </div>

                                                        <span
                                                            className={`repair-status ${repairStatusClass(
                                                                expired
                                                                    ? "Expired"
                                                                    : quote.status ||
                                                                          "Pending"
                                                            )}`}
                                                        >
                                                            {expired
                                                                ? "Expired"
                                                                : quote.status ||
                                                                  "Pending"}
                                                        </span>
                                                    </div>

                                                    {quote.items?.length >
                                                        0 && (
                                                        <div className="repair-quotation-items">
                                                            {quote.items.map(
                                                                (
                                                                    item,
                                                                    index
                                                                ) => (
                                                                    <div
                                                                        className="repair-quotation-item"
                                                                        key={`${quote.version}-${index}`}
                                                                    >
                                                                        <div>
                                                                            <strong>
                                                                                {
                                                                                    item.description
                                                                                }
                                                                            </strong>

                                                                            <span>
                                                                                {item.type ||
                                                                                    "Item"}{" "}
                                                                                ·
                                                                                Qty:{" "}
                                                                                {
                                                                                    item.quantity
                                                                                }
                                                                            </span>
                                                                        </div>

                                                                        <strong className="repair-quotation-price">
                                                                            {formatRepairMoney(
                                                                                item.unitPrice
                                                                            )}
                                                                        </strong>
                                                                    </div>
                                                                )
                                                            )}
                                                        </div>
                                                    )}

                                                    <div className="repair-quotation-total">
                                                        <span>
                                                            Quotation Total
                                                        </span>

                                                        <strong>
                                                            {formatRepairMoney(
                                                                quote.total
                                                            )}
                                                        </strong>
                                                    </div>

                                                    {quote.scope && (
                                                        <div className="repair-quotation-extra">
                                                            <strong>
                                                                Scope of Work
                                                            </strong>
                                                            <p>{quote.scope}</p>
                                                        </div>
                                                    )}

                                                    {quote.warrantyTerms && (
                                                        <div className="repair-quotation-extra">
                                                            <strong>
                                                                Warranty Terms
                                                            </strong>
                                                            <p>
                                                                {
                                                                    quote.warrantyTerms
                                                                }
                                                            </p>
                                                        </div>
                                                    )}

                                                    {quote.validUntil && (
                                                        <p className="repair-details-muted">
                                                            Valid until:{" "}
                                                            {formatRepairDate(
                                                                quote.validUntil
                                                            )}
                                                        </p>
                                                    )}

                                                    {quote.decisionNote && (
                                                        <div className="repair-quotation-extra">
                                                            <strong>
                                                                Decision Note
                                                            </strong>
                                                            <p>
                                                                {
                                                                    quote.decisionNote
                                                                }
                                                            </p>
                                                        </div>
                                                    )}

                                                    {quote.respondedAt && (
                                                        <p className="repair-details-muted">
                                                            Decision recorded:{" "}
                                                            {formatRepairDate(
                                                                quote.respondedAt
                                                            )}
                                                        </p>
                                                    )}

                                                    {isLatest &&
                                                        canRespond && (
                                                            <div className="repair-customer-decision">
                                                                <h4>
                                                                    Your
                                                                    Decision
                                                                </h4>

                                                                <p>
                                                                    Please
                                                                    review the
                                                                    quotation
                                                                    and its
                                                                    terms
                                                                    before
                                                                    accepting or
                                                                    rejecting
                                                                    the repair
                                                                    proposal.
                                                                </p>

                                                                {expired && (
                                                                    <div className="repair-alert">
                                                                        This
                                                                        quotation
                                                                        has
                                                                        expired.
                                                                        You
                                                                        cannot
                                                                        accept
                                                                        it. A
                                                                        revised
                                                                        quotation
                                                                        is
                                                                        required.
                                                                    </div>
                                                                )}

                                                                <label className="repair-decision-note">
                                                                    <span>
                                                                        Decision
                                                                        Note
                                                                        (Optional)
                                                                    </span>

                                                                    <textarea
                                                                        value={
                                                                            decisionNote
                                                                        }
                                                                        onChange={(
                                                                            event
                                                                        ) =>
                                                                            setDecisionNote(
                                                                                event
                                                                                    .target
                                                                                    .value
                                                                            )
                                                                        }
                                                                        maxLength={
                                                                            2000
                                                                        }
                                                                        rows={
                                                                            3
                                                                        }
                                                                        placeholder="Add a note about your decision..."
                                                                        disabled={
                                                                            decisionBusy
                                                                        }
                                                                    />
                                                                </label>

                                                                {decisionError && (
                                                                    <div
                                                                        className="repair-alert"
                                                                        role="alert"
                                                                    >
                                                                        {
                                                                            decisionError
                                                                        }
                                                                    </div>
                                                                )}

                                                                <div className="repair-decision-actions">
                                                                    <button
                                                                        type="button"
                                                                        className="repair-reject-btn"
                                                                        disabled={
                                                                            decisionBusy
                                                                        }
                                                                        onClick={() =>
                                                                            submitQuotationDecision(
                                                                                "Rejected"
                                                                            )
                                                                        }
                                                                    >
                                                                        {decisionBusy
                                                                            ? "Processing..."
                                                                            : "Reject Quotation"}
                                                                    </button>

                                                                    <button
                                                                        type="button"
                                                                        className="repair-accept-btn"
                                                                        disabled={
                                                                            decisionBusy ||
                                                                            isLatestQuoteExpired
                                                                        }
                                                                        onClick={() =>
                                                                            submitQuotationDecision(
                                                                                "Accepted"
                                                                            )
                                                                        }
                                                                    >
                                                                        {decisionBusy
                                                                            ? "Processing..."
                                                                            : "Accept Quotation"}
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        )}

                                                    {isLatest &&
                                                        decisionSuccess && (
                                                            <div
                                                                className="repair-success"
                                                                role="status"
                                                            >
                                                                {
                                                                    decisionSuccess
                                                                }
                                                            </div>
                                                        )}

                                                    {isLatest &&
                                                        !canRespond &&
                                                        quote.status === "Accepted" &&
                                                        !decisionSuccess && (
                                                            <div className="repair-success">
                                                                You accepted this quotation. Your decision has been recorded.
                                                            </div>
                                                        )}

                                                    {isLatest &&
                                                        !canRespond &&
                                                        quote.status === "Rejected" &&
                                                        !decisionSuccess && (
                                                            <div className="repair-alert">
                                                                You rejected this quotation. A revised quotation may be issued
                                                                by the repair team.
                                                            </div>
                                                        )}
                                                </article>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        </>
                    ) : null}
                </div>

                <footer className="repair-modal-footer repair-details-footer">
                    <button
                        type="button"
                        className="repair-secondary-btn"
                        onClick={onClose}
                    >
                        Close
                    </button>
                </footer>
            </section>
        </div>
    );
}

function DetailRow({ label, value }) {
    return (
        <div className="repair-detail-row">
            <span>{label}</span>
            <strong>{value || "—"}</strong>
        </div>
    );
}


export default function MyRepairRequests() {
    const user = getSession().user;

    const [cases, setCases] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    const [modalOpen, setModalOpen] = useState(false);
    const [selectedCaseId, setSelectedCaseId] = useState(null);

    const loadCases = async () => {
        setError("");
        setLoading(true);

        try {
            const data = await api("/cases");
            setCases(data);
        } catch (err) {
            setError(err.message || "Could not load your repair requests.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadCases();
    }, []);

    return (
        <section className="repair-page">
            <header className="repair-page-header">
                <div>
                    <h1>My Repair Requests</h1>
                    <p>
                        Track your device repair requests and submit a new one.
                    </p>
                </div>

                <button
                    type="button"
                    className="repair-primary-btn"
                    onClick={() => {
                        setSuccessMessage("");
                        setModalOpen(true);
                    }}
                >
                    Add Request
                </button>
            </header>

            {successMessage && (
                <div className="repair-success" role="status">
                    {successMessage}
                </div>
            )}

            {error && (
                <div className="repair-alert" role="alert">
                    {error}
                </div>
            )}

            <section className="repair-list-card">
                <div className="repair-list-heading">
                    <div>
                        <h2>Your repair requests</h2>
                        <p>
                            View the current status of your submitted devices.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-refresh-btn"
                        onClick={loadCases}
                        disabled={loading}
                    >
                        {loading ? "Refreshing..." : "Refresh"}
                    </button>
                </div>

                {loading ? (
                    <p className="repair-empty">
                        Loading your requests...
                    </p>
                ) : cases.length === 0 ? (
                    <div className="repair-empty">
                        <h3>No repair requests yet</h3>
                        <p>
                            Submit your first repair request to start tracking
                            your device.
                        </p>

                        <button
                            type="button"
                            className="repair-primary-btn"
                            onClick={() => {
                                setSuccessMessage("");
                                setModalOpen(true);
                            }}
                        >
                            Submit Repair Request
                        </button>
                    </div>
                ) : (
                    <div className="repair-table-wrapper">
                        <table className="repair-table">
                            <thead>
                                <tr>
                                    <th>Case Number</th>
                                    <th>Device</th>
                                    <th>Status</th>
                                    <th>Submitted On</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                {cases.map((item) => (
                                    <tr key={item._id}>
                                        <td>{item.caseNumber || "—"}</td>

                                        <td>
                                            {[
                                                item.device?.brand,
                                                item.device?.model,
                                            ]
                                                .filter(Boolean)
                                                .join(" ") || "—"}
                                        </td>

                                        <td>
                                            <span
                                                className={`repair-status ${repairStatusClass(
                                                    item.status || "Submitted"
                                                )}`}
                                            >
                                                {item.status || "Submitted"}
                                            </span>
                                        </td>

                                        <td>
                                            {item.createdAt
                                                ? new Date(
                                                      item.createdAt
                                                  ).toLocaleDateString()
                                                : "—"}
                                        </td>

                                        <td>
                                            <button
                                                type="button"
                                                className="repair-view-btn"
                                                onClick={() =>
                                                    setSelectedCaseId(item._id)
                                                }
                                            >
                                                View
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {selectedCaseId && (
                    <CaseDetailsModal
                        caseId={selectedCaseId}
                        onClose={() => setSelectedCaseId(null)}
                        onUpdated={loadCases}
                    />
                )}
            </section>

            {modalOpen && (
                <RepairRequestModal
                    user={user}
                    onClose={() => setModalOpen(false)}
                    onCreated={async () => {
                        setModalOpen(false);
                        setSuccessMessage(
                            "Your repair request has been submitted successfully."
                        );
                        await loadCases();
                    }}
                />
            )}
        </section>
    );
}