import { useState } from "react";

const when = (value) =>
    value ? new Date(value).toLocaleString() : "—";

export default function WarrantyRequestForm({
    options,
    optionsPage,
    optionsTotal,
    onOptionsPage,
    busy,
    onCreate,
}) {
    const available = options.filter((option) => option.eligible);

    const [selected, setSelected] = useState(
        available[0]?._id || ""
    );

    const [fault, setFault] = useState("");
    const [method, setMethod] = useState("Walk-in");
    const [files, setFiles] = useState([]);
    const [error, setError] = useState("");

    const option = available.find(
        (item) => item._id === selected
    );

    function choose(event) {
        const chosen = [...event.target.files];

        event.target.value = "";

        const next = [...files, ...chosen];

        if (
            next.length > 3 ||
            next.some(
                (file) =>
                    ![
                        "image/jpeg",
                        "image/png",
                        "image/webp",
                    ].includes(file.type) ||
                    file.size > 2 * 1024 * 1024
            ) ||
            next.reduce((total, file) => total + file.size, 0) >
                4 * 1024 * 1024
        ) {
            setError(
                "Choose up to 3 JPG, PNG or WebP images: 2 MB each and 4 MB total."
            );
            return;
        }

        setFiles(next);
        setError("");
    }

    async function submit(event) {
        event.preventDefault();
        setError("");

        if (!option || !fault.trim() || !files.length) {
            setError(
                "Choose a delivered repair, describe the recurring fault and attach evidence."
            );
            return;
        }

        const form = new FormData();

        form.append(
            "claim",
            JSON.stringify({
                originalCase: selected,
                fault,
                followupMethod: method,
            })
        );

        files.forEach((file) => {
            form.append("evidence", file);
        });

        const result = await onCreate(form);

        if (!result.ok) {
            setError(result.message);
        } else {
            setFault("");
            setMethod("Walk-in");
            setFiles([]);
            setError("");
        }
    }

    return (
        <section className="customer-panel warranty-request-panel">
            <div className="customer-panel-heading">
                <div>
                    <h2>Request Warranty Support</h2>
                    <p>
                        Submit a warranty claim for a previously repaired
                        device after its completed return delivery.
                    </p>
                </div>
            </div>

            <form
                className="warranty-request-form"
                onSubmit={submit}
            >
                {error && (
                    <div className="warranty-alert warranty-alert-error">
                        {error}
                    </div>
                )}

                {!available.length ? (
                    <div className="warranty-alert warranty-alert-info">
                        No eligible delivered repair is available on this
                        page. Completed repair work and a recorded return
                        delivery are required.
                    </div>
                ) : (
                    <>
                        <div className="warranty-form-grid">
                            <label className="warranty-field warranty-field-full">
                                <span>Original Delivered Repair</span>

                                <select
                                    value={option ? selected : ""}
                                    disabled={busy}
                                    onChange={(event) =>
                                        setSelected(event.target.value)
                                    }
                                >
                                    {available.map((item) => (
                                        <option
                                            key={item._id}
                                            value={item._id}
                                        >
                                            {item.caseNumber} — {item.device}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        {option && (
                            <div className="warranty-information-box warranty-source-details">
                                <h3>Original Repair Information</h3>

                                <div className="warranty-detail-grid">
                                    <div>
                                        <span>Delivered</span>
                                        <strong>
                                            {when(option.source.deliveredAt)}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>Warranty Duration</span>
                                        <strong>
                                            {option.source.agreedDurationDays === null
                                                ? "Staff verification required"
                                                : `${option.source.agreedDurationDays} days from delivery`}
                                        </strong>
                                    </div>
                                </div>

                                <h4>Original Repair Scope</h4>
                                <p className="warranty-pre-wrap">
                                    {option.source.originalScope}
                                </p>

                                <h4>Agreed Warranty Terms</h4>
                                <p className="warranty-pre-wrap">
                                    {option.source.warrantyTerms}
                                </p>
                            </div>
                        )}

                        <div className="warranty-form-grid">
                            <label className="warranty-field warranty-field-full">
                                <span>Recurring Fault</span>

                                <textarea
                                    rows="4"
                                    maxLength="4000"
                                    value={fault}
                                    required
                                    disabled={busy}
                                    placeholder="Describe the recurring issue with your device..."
                                    onChange={(event) =>
                                        setFault(event.target.value)
                                    }
                                />
                            </label>

                            <label className="warranty-field">
                                <span>Follow-up Arrival Method</span>

                                <select
                                    value={method}
                                    disabled={busy}
                                    onChange={(event) =>
                                        setMethod(event.target.value)
                                    }
                                >
                                    <option value="Walk-in">
                                        Bring the device to the centre
                                    </option>

                                    <option value="Pickup">
                                        Request pickup after staff creates
                                        the follow-up case
                                    </option>
                                </select>
                            </label>
                        </div>

                        <div className="warranty-upload-section">
                            <div>
                                <h3>Evidence Images</h3>
                                <p>
                                    Attach 1–3 photos showing the recurring
                                    fault. JPG, PNG or WebP, at most 2 MB
                                    each and 4 MB total.
                                </p>
                            </div>

                            <label className="warranty-upload-button">
                                Add Evidence Images

                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    hidden
                                    disabled={busy || files.length >= 3}
                                    onChange={choose}
                                />
                            </label>

                            {files.length > 0 && (
                                <div className="warranty-selected-files">
                                    {files.map((file, index) => (
                                        <div
                                            className="warranty-selected-file"
                                            key={`${file.name}:${index}`}
                                        >
                                            <span>
                                                {file.name} (
                                                {Math.ceil(file.size / 1024)} KB)
                                            </span>

                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() =>
                                                    setFiles((old) =>
                                                        old.filter(
                                                            (_, fileIndex) =>
                                                                fileIndex !== index
                                                        )
                                                    )
                                                }
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="warranty-alert warranty-alert-info">
                            Submitting a claim requests a coverage review.
                            Repair work starts after physical receipt and
                            your acceptance of its quotation. Covered items
                            will be quoted at zero charge.
                        </div>

                        <div className="warranty-form-actions">
                            <button
                                type="submit"
                                className="warranty-primary-action"
                                disabled={
                                    busy ||
                                    !option ||
                                    !fault.trim() ||
                                    !files.length
                                }
                            >
                                Submit Warranty Claim
                            </button>
                        </div>
                    </>
                )}

                <div className="warranty-pagination warranty-options-pagination">
                    <button
                        type="button"
                        className="warranty-pagination-button"
                        disabled={busy || optionsPage === 1}
                        onClick={() =>
                            onOptionsPage(optionsPage - 1)
                        }
                    >
                        Previous Repairs
                    </button>

                    <span>
                        Repair Page {optionsPage} of{" "}
                        {Math.max(1, Math.ceil(optionsTotal / 10))}
                    </span>

                    <button
                        type="button"
                        className="warranty-pagination-button"
                        disabled={
                            busy ||
                            optionsPage * 10 >= optionsTotal
                        }
                        onClick={() =>
                            onOptionsPage(optionsPage + 1)
                        }
                    >
                        Next Repairs
                    </button>
                </div>

                {options.some((item) => !item.eligible) && (
                    <details className="warranty-unavailable-details">
                        <summary>
                            Why Other Delivered Devices Are Unavailable
                        </summary>

                        {options
                            .filter((item) => !item.eligible)
                            .map((item) => (
                                <p key={item._id}>
                                    {item.caseNumber}: {item.reason}
                                </p>
                            ))}
                    </details>
                )}
            </form>
        </section>
    );
}