import { useEffect, useRef, useState } from "react";

function LoanRequestDialog({
    device,
    session,
    onClose,
    onSubmitted,
}) {
    const [contactName, setContactName] = useState(
        session.user.fullName || ""
    );
    const [contactPhone, setContactPhone] = useState(
        session.user.phone || ""
    );
    const [notes, setNotes] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const requestController = useRef(null);

    useEffect(() => {
        return () => requestController.current?.abort();
    }, []);

    async function handleSubmit(event) {
        event.preventDefault();

        if (submitting) return;

        setError("");

        const name = contactName.trim();
        const phone = contactPhone.trim();

        if (name.length < 2 || name.length > 100) {
            setError("Contact name must contain 2 to 100 characters.");
            return;
        }

        if (!/^\+?[0-9]{7,15}$/.test(phone)) {
            setError("Please provide a valid phone number.");
            return;
        }

        if (notes.trim().length > 1000) {
            setError("Notes must contain no more than 1000 characters.");
            return;
        }

        const controller = new AbortController();
        requestController.current = controller;
        setSubmitting(true);

        try {
            const response = await fetch(
                "http://localhost:5001/api/loan-requests",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${session.token}`,
                    },
                    signal: controller.signal,
                    body: JSON.stringify({
                        deviceId: device._id,
                        contactName: name,
                        contactPhone: phone,
                        notes: notes.trim(),
                    }),
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to submit your request."
                );
            }

            if (!controller.signal.aborted) {
                onSubmitted(data.request);
            }
        } catch (err) {
            if (!controller.signal.aborted) {
                setError(
                    err.message || "Unable to connect to the server."
                );
            }
        } finally {
            if (!controller.signal.aborted) {
                setSubmitting(false);
            }
        }
    }

    return (
        <div
            className="repair-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !submitting) {
                    onClose();
                }
            }}
        >
            <section
                className="repair-modal f4-request-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f4-request-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">DEVICE LENDING</p>
                        <h2 id="f4-request-title">Request a loan device</h2>
                        <p>
                            Submit your contact details for this temporary
                            replacement device.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-modal-close"
                        aria-label="Close dialog"
                        disabled={submitting}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </header>

                <form onSubmit={handleSubmit}>
                    <div className="repair-modal-content">
                        <div className="f4-selected-device">
                            <span className="f4-device-code">
                                {device.deviceCode}
                            </span>
                            <h3>{device.name}</h3>
                            <div className="f4-device-tags">
                                <span className="f4-device-tag">
                                    {device.category}
                                </span>
                                <span className="repair-status repair-status--approved">
                                    {device.status}
                                </span>
                            </div>
                        </div>

                        <div className="repair-alert f4-alert-info">
                            Submitting a request does not reserve the device.
                            Approval is required before a loan can be issued.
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
                                <span>Contact name *</span>
                                <input
                                    value={contactName}
                                    onChange={(event) =>
                                        setContactName(event.target.value)
                                    }
                                    autoComplete="name"
                                    required
                                    disabled={submitting}
                                />
                            </label>

                            <label className="repair-field f4-field-full">
                                <span>Contact phone *</span>
                                <input
                                    type="tel"
                                    value={contactPhone}
                                    onChange={(event) =>
                                        setContactPhone(event.target.value)
                                    }
                                    autoComplete="tel"
                                    required
                                    disabled={submitting}
                                />
                            </label>

                            <label className="repair-field f4-field-full">
                                <span>Notes (optional)</span>
                                <textarea
                                    rows={4}
                                    maxLength={1000}
                                    value={notes}
                                    onChange={(event) =>
                                        setNotes(event.target.value)
                                    }
                                    disabled={submitting}
                                />
                                <small>
                                    Maximum 1000 characters.
                                </small>
                            </label>
                        </div>
                    </div>

                    <footer className="repair-modal-footer">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            className="repair-primary-btn"
                            disabled={submitting}
                        >
                            {submitting
                                ? "Submitting..."
                                : "Submit request"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}

export default LoanRequestDialog;