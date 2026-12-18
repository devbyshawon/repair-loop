import { useState } from "react";

function LoanDeviceEditor({ device = null, onSave, onClose }) {
    const [details, setDetails] = useState(() => ({
        deviceCode: device?.deviceCode || "",
        name: device?.name || "",
        category: device?.category || "Smartphone",
        brand: device?.brand || "",
        model: device?.model || "",
        condition: device?.condition || "Good",
        conditionNotes: device?.conditionNotes || "",
        status: device?.status || "Available",
    }));

    const [accessoriesText, setAccessoriesText] = useState(
        () => device?.accessories?.join("\n") || ""
    );

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const locked = Boolean(
        device &&
        (!["Available", "Unavailable"].includes(device.status) ||
            device.activeLoan)
    );

    function updateField(field, value) {
        setDetails((current) => ({
            ...current,
            [field]: value,
        }));
    }

    async function handleSubmit(event) {
        event.preventDefault();

        if (saving || locked || typeof onSave !== "function") return;

        setError("");

        const requiredFields = ["deviceCode", "name", "brand", "model"];

        if (requiredFields.some((field) => !details[field].trim())) {
            setError("Complete all required device details.");
            return;
        }

        const accessories = accessoriesText
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);

        setSaving(true);

        try {
            await onSave({
                ...details,
                deviceCode: details.deviceCode.trim().toUpperCase(),
                name: details.name.trim(),
                brand: details.brand.trim(),
                model: details.model.trim(),
                conditionNotes: details.conditionNotes.trim(),
                accessories,
            });

            onClose();
        } catch (err) {
            setError(err.message || "Unable to save the device.");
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
                className="repair-modal f4-editor-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f4-device-editor-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">DEVICE INVENTORY</p>
                        <h2 id="f4-device-editor-title">
                            {device ? "Edit loan device" : "Add loan device"}
                        </h2>
                        <p>
                            {device
                                ? "Update the device information and availability."
                                : "Add a device to the temporary lending pool."}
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
                        {locked ? (
                            <div className="repair-alert f4-alert-warning">
                                This device is part of an active loan. Pool
                                details can be edited after its return has
                                been accepted.
                            </div>
                        ) : (
                            <>
                                {error && (
                                    <div
                                        className="repair-alert f4-alert-error"
                                        role="alert"
                                    >
                                        {error}
                                    </div>
                                )}

                                <div className="repair-form-grid">
                                    {[
                                        ["deviceCode", "Device code"],
                                        ["name", "Device name"],
                                        ["brand", "Brand"],
                                        ["model", "Model"],
                                    ].map(([field, label]) => (
                                        <label
                                            className="repair-field"
                                            key={field}
                                        >
                                            <span>{label} *</span>
                                            <input
                                                required
                                                value={details[field]}
                                                disabled={saving}
                                                onChange={(event) =>
                                                    updateField(
                                                        field,
                                                        event.target.value
                                                    )
                                                }
                                            />
                                        </label>
                                    ))}

                                    <label className="repair-field">
                                        <span>Category *</span>
                                        <select
                                            value={details.category}
                                            disabled={saving}
                                            onChange={(event) =>
                                                updateField(
                                                    "category",
                                                    event.target.value
                                                )
                                            }
                                        >
                                            {[
                                                "Smartphone",
                                                "Laptop",
                                                "Tablet",
                                                "Other",
                                            ].map((value) => (
                                                <option
                                                    key={value}
                                                    value={value}
                                                >
                                                    {value}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="repair-field">
                                        <span>Condition *</span>
                                        <select
                                            value={details.condition}
                                            disabled={saving}
                                            onChange={(event) =>
                                                updateField(
                                                    "condition",
                                                    event.target.value
                                                )
                                            }
                                        >
                                            {[
                                                "Excellent",
                                                "Good",
                                                "Fair",
                                            ].map((value) => (
                                                <option
                                                    key={value}
                                                    value={value}
                                                >
                                                    {value}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="repair-field f4-field-full">
                                        <span>Condition notes</span>
                                        <textarea
                                            rows={3}
                                            value={details.conditionNotes}
                                            disabled={saving}
                                            onChange={(event) =>
                                                updateField(
                                                    "conditionNotes",
                                                    event.target.value
                                                )
                                            }
                                        />
                                    </label>

                                    <label className="repair-field f4-field-full">
                                        <span>Accessories</span>
                                        <textarea
                                            rows={4}
                                            value={accessoriesText}
                                            disabled={saving}
                                            onChange={(event) =>
                                                setAccessoriesText(
                                                    event.target.value
                                                )
                                            }
                                        />
                                        <small>
                                            Enter one accessory per line.
                                        </small>
                                    </label>

                                    <label className="repair-field">
                                        <span>Availability *</span>
                                        <select
                                            value={details.status}
                                            disabled={saving}
                                            onChange={(event) =>
                                                updateField(
                                                    "status",
                                                    event.target.value
                                                )
                                            }
                                        >
                                            <option value="Available">
                                                Available
                                            </option>
                                            <option value="Unavailable">
                                                Unavailable
                                            </option>
                                        </select>
                                    </label>
                                </div>
                            </>
                        )}
                    </div>

                    <footer className="repair-modal-footer">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={saving}
                            onClick={onClose}
                        >
                            Cancel
                        </button>

                        {!locked && (
                            <button
                                type="submit"
                                className="repair-primary-btn"
                                disabled={
                                    saving ||
                                    typeof onSave !== "function"
                                }
                            >
                                {saving ? "Saving..." : "Save device"}
                            </button>
                        )}
                    </footer>
                </form>
            </section>
        </div>
    );
}

export default LoanDeviceEditor;