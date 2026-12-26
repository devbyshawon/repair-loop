import { useState } from "react";
import LoanDeviceEditor from "./LoanDeviceEditor";

function statusClass(status) {
    const map = {
        Available: "repair-status--approved",
        Reserved: "repair-status--pending",
        Issued: "repair-status--in-progress",
        AwaitingInspection: "repair-status--assessing",
        Unavailable: "repair-status--cancelled",
    };

    return map[status] || "repair-status--submitted";
}

function LoanDeviceManagement({
    devices = [],
    loading = false,
    error = "",
    onRefresh,
    onCreate,
    onUpdate,
}) {
    const [editor, setEditor] = useState(null);

    function canEdit(device) {
        return (
            ["Available", "Unavailable"].includes(device.status) &&
            !device.activeLoan
        );
    }

    async function handleSave(details) {
        if (editor.mode === "create") {
            await onCreate(details);
        } else {
            await onUpdate(editor.device._id, details);
        }
    }

    return (
        <section className="repair-list-card f4-device-management">
            <div className="repair-list-heading">
                <div>
                    <h2>Loan Device Pool Management</h2>
                    <p>
                        Maintain device information, condition, accessories
                        and availability.
                    </p>
                </div>

                <div className="f4-heading-actions">
                    <button
                        type="button"
                        className="repair-refresh-btn"
                        onClick={onRefresh}
                        disabled={loading || typeof onRefresh !== "function"}
                    >
                        Refresh
                    </button>

                    <button
                        type="button"
                        className="repair-primary-btn"
                        onClick={() =>
                            setEditor({ mode: "create", device: null })
                        }
                        disabled={loading || typeof onCreate !== "function"}
                    >
                        Add device
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="repair-empty">
                    <p>Loading loan device inventory...</p>
                </div>
            ) : error ? (
                <div className="repair-alert f4-alert-error" role="alert">
                    {error}
                </div>
            ) : devices.length === 0 ? (
                <div className="repair-empty">
                    <h3>No loan devices added</h3>
                    <p>
                        Add a device to make it available for customer loan
                        requests.
                    </p>
                    <button
                        type="button"
                        className="repair-primary-btn"
                        onClick={() =>
                            setEditor({ mode: "create", device: null })
                        }
                    >
                        Add first device
                    </button>
                </div>
            ) : (
                <div className="repair-table-wrapper">
                    <table className="repair-table f4-management-table">
                        <thead>
                            <tr>
                                <th>Device</th>
                                <th>Category</th>
                                <th>Condition</th>
                                <th>Accessories</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {devices.map((device) => (
                                <tr key={device._id}>
                                    <td>
                                        <div className="f4-table-primary">
                                            {device.name}
                                        </div>
                                        <span className="f4-table-secondary">
                                            {device.deviceCode}
                                        </span>
                                    </td>

                                    <td>{device.category}</td>
                                    <td>{device.condition}</td>

                                    <td className="f4-table-wrap">
                                        {device.accessories?.length
                                            ? device.accessories.join(", ")
                                            : "None listed"}
                                    </td>

                                    <td>
                                        <span
                                            className={`repair-status ${statusClass(
                                                device.status
                                            )}`}
                                        >
                                            {device.status}
                                        </span>
                                    </td>

                                    <td>
                                        <div className="f4-table-actions">
                                            <button
                                                type="button"
                                                className="repair-view-btn"
                                                aria-label={`Edit ${device.name}`}
                                                onClick={() =>
                                                    setEditor({
                                                        mode: "edit",
                                                        device,
                                                    })
                                                }
                                                disabled={
                                                    !canEdit(device) ||
                                                    typeof onUpdate !== "function"
                                                }
                                            >
                                                Edit
                                            </button>

                                            {!canEdit(device) && (
                                                <span className="f4-table-secondary">
                                                    Active loan
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {editor && (
                <LoanDeviceEditor
                    key={editor.device?._id || "new-device"}
                    device={editor.device}
                    onSave={handleSave}
                    onClose={() => setEditor(null)}
                />
            )}
        </section>
    );
}

export default LoanDeviceManagement;