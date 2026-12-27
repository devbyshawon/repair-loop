import { useState } from "react";
import { createPortal } from "react-dom";
import TransportMap from "./TransportMap";

const labels = {
    RepairPickup: "Repair pickup",
    RepairReturn: "Repair return",
    LoanDelivery: "Loan delivery",
    LoanCollection: "Loan collection",
};

const date = (value) =>
    value ? new Date(value).toLocaleString("en-GB") : "Not recorded";

const arrivalText = (task) =>
    ["RepairPickup", "LoanCollection"].includes(task.type)
        ? "The device has physically arrived at the repair centre."
        : "The device has been physically handed over to the customer at the confirmed address.";

export default function TransportTaskCard({
    task,
    role,
    staff,
    busy,
    onAction,
}) {
    const manager = ["Manager", "Admin"].includes(role);
    const pending = task.status === "Pending";

    const [dialog, setDialog] = useState("");
    const [assignedId, setAssignedId] = useState(
        task.assignedTo?._id || ""
    );
    const [notes, setNotes] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [dialogError, setDialogError] = useState("");

    const history = Array.isArray(task.history) ? task.history : [];

    function open(kind) {
        setNotes("");
        setConfirmed(false);
        setDialogError("");

        if (kind === "assignment") {
            setAssignedId(task.assignedTo?._id || "");
        }

        setDialog(kind);
    }

    function close() {
        if (busy) return;
        setDialog("");
        setDialogError("");
    }

    async function submit(event) {
        event.preventDefault();

        const details =
            dialog === "assignment"
                ? { deliveryStaffId: assignedId }
                : dialog === "cancel"
                    ? { reason: notes }
                    : { notes };

        const result = await onAction(task, dialog, details);

        if (result.ok) {
            setDialog("");
            setDialogError("");
        } else {
            setDialogError(result.message);
        }
    }

    const statusClass = `transport-status transport-status--${task.status.toLowerCase()}`;

    const viewModal =
        dialog === "view"
            ? createPortal(
                <div
                    className="warranty-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            close();
                        }
                    }}
                >
                    <section
                        className="warranty-modal transport-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`transport-modal-${task._id}`}
                    >
                        <header className="warranty-modal-header">
                            <div>
                                <span className="warranty-modal-eyebrow">
                                    TRANSPORT DETAILS
                                </span>
                                <h2 id={`transport-modal-${task._id}`}>
                                    Task details
                                </h2>
                                <span className={statusClass}>
                                    {task.status}
                                </span>
                            </div>

                            <button
                                type="button"
                                className="warranty-modal-close"
                                onClick={close}
                                aria-label="Close"
                            >
                                ×
                            </button>
                        </header>

                        <div className="warranty-modal-body">
                            <section className="warranty-detail-section">
                                <h3>Task information</h3>

                                <div className="warranty-detail-grid">
                                    <div>
                                        <span>Task type</span>
                                        <strong>
                                            {labels[task.type] || task.type}
                                        </strong>
                                    </div>
                                    <div>
                                        <span>Status</span>
                                        <strong>{task.status}</strong>
                                    </div>
                                    <div>
                                        <span>Device</span>
                                        <strong>{task.deviceLabel}</strong>
                                    </div>
                                    <div>
                                        <span>Source</span>
                                        <strong>{task.sourceLabel}</strong>
                                    </div>
                                    <div>
                                        <span>Contact name</span>
                                        <strong>{task.contact.name}</strong>
                                    </div>
                                    <div>
                                        <span>Phone</span>
                                        <strong>{task.contact.phone}</strong>
                                    </div>
                                    <div>
                                        <span>Assigned to</span>
                                        <strong>
                                            {task.assignedTo?.fullName ||
                                                "Awaiting assignment"}
                                        </strong>
                                    </div>
                                    <div>
                                        <span>Requested</span>
                                        <strong>{date(task.createdAt)}</strong>
                                    </div>

                                    {task.completedAt && (
                                        <div>
                                            <span>Completed</span>
                                            <strong>{date(task.completedAt)}</strong>
                                        </div>
                                    )}

                                    {task.cancelledAt && (
                                        <div>
                                            <span>Cancelled</span>
                                            <strong>{date(task.cancelledAt)}</strong>
                                        </div>
                                    )}
                                </div>
                            </section>

                            <section className="warranty-detail-section">
                                <h3>Confirmed location</h3>

                                <div className="warranty-information-box transport-location-details">
                                    <p>{task.location.address}</p>
                                    <span>
                                        {Number(task.location.latitude).toFixed(6)}
                                        ,{" "}
                                        {Number(task.location.longitude).toFixed(6)}
                                    </span>
                                </div>

                                <div className="transport-map-container">
                                    <TransportMap
                                        latitude={task.location.latitude}
                                        longitude={task.location.longitude}
                                        readOnly
                                    />
                                </div>
                            </section>

                            {task.cancellationReason && (
                                <section className="warranty-detail-section">
                                    <h3>Cancellation reason</h3>
                                    <p className="transport-modal-description">
                                        {task.cancellationReason}
                                    </p>
                                </section>
                            )}

                            {(task.type === "LoanDelivery" ||
                                task.type === "LoanCollection") && (
                                <div className="warranty-alert warranty-alert-info">
                                    {task.type === "LoanDelivery"
                                        ? "F4 staff must record the loan issue, handover condition and due date before this delivery can be completed."
                                        : "Collection completion records arrival at the centre. F4 inspection and acceptance control when the device becomes available again."}
                                </div>
                            )}

                            <section className="warranty-history-section">
                                <h3>
                                    Task history
                                    <span>{history.length}</span>
                                </h3>

                                {!history.length ? (
                                    <p>No history has been recorded yet.</p>
                                ) : (
                                    <div className="warranty-history-list">
                                        {history.map((item, index) => (
                                            <div
                                                className="warranty-history-item"
                                                key={
                                                    item._id ||
                                                    `${item.action}-${item.at}-${index}`
                                                }
                                            >
                                                <span className="warranty-history-dot" />
                                                <div>
                                                    <strong>{item.action}</strong>
                                                    <time>{date(item.at)}</time>
                                                    {item.notes && (
                                                        <p>{item.notes}</p>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </div>

                        <footer className="warranty-modal-footer">
                            <button
                                type="button"
                                className="warranty-secondary-button"
                                onClick={close}
                            >
                                Close
                            </button>
                        </footer>
                    </section>
                </div>,
                document.body
            )
            : null;

    const actionTitle =
        dialog === "assignment"
            ? "Assign Delivery Staff"
            : dialog === "cancel"
                ? "Cancel transport task"
                : "Confirm physical handover";

    const actionModal =
        dialog && dialog !== "view"
            ? createPortal(
                <div
                    className="warranty-action-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            close();
                        }
                    }}
                >
                    <section
                        className="warranty-action-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`transport-action-${task._id}`}
                    >
                        <form
                            className="warranty-modal-form"
                            onSubmit={submit}
                        >
                            <section className="warranty-modal-section">
                                <span className="warranty-modal-eyebrow">
                                    TRANSPORT ACTION
                                </span>
                                <h3 id={`transport-action-${task._id}`}>
                                    {actionTitle}
                                </h3>

                                {dialogError && (
                                    <div
                                        className="warranty-alert warranty-alert-error"
                                        role="alert"
                                    >
                                        {dialogError}
                                    </div>
                                )}

                                {dialog === "assignment" && (
                                    <>
                                        <div className="warranty-information-box">
                                            <h4>Assignment information</h4>
                                            <p>
                                                Select the Delivery Staff member
                                                responsible for this transport task.
                                            </p>
                                        </div>

                                        <label className="warranty-field">
                                            <span>Delivery Staff</span>
                                            <select
                                                value={assignedId}
                                                required
                                                disabled={busy}
                                                onChange={(event) =>
                                                    setAssignedId(event.target.value)
                                                }
                                            >
                                                <option value="" disabled>
                                                    Select Delivery Staff
                                                </option>

                                                {task.assignedTo &&
                                                    !staff.some(
                                                        (person) =>
                                                            person._id ===
                                                            task.assignedTo._id
                                                    ) && (
                                                        <option
                                                            value={task.assignedTo._id}
                                                            disabled
                                                        >
                                                            {task.assignedTo.fullName} · no longer eligible
                                                        </option>
                                                    )}

                                                {staff.map((person) => (
                                                    <option
                                                        key={person._id}
                                                        value={person._id}
                                                    >
                                                        {person.fullName}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    </>
                                )}

                                {dialog === "complete" && (
                                    <>
                                        <div className="warranty-information-box">
                                            <h4>Handover confirmation</h4>
                                            <p>{arrivalText(task)}</p>
                                        </div>

                                        <label className="warranty-checkbox">
                                            <input
                                                type="checkbox"
                                                required
                                                checked={confirmed}
                                                disabled={busy}
                                                onChange={(event) =>
                                                    setConfirmed(event.target.checked)
                                                }
                                            />
                                            <span>
                                                I confirm this physical handover
                                                is complete.
                                            </span>
                                        </label>
                                    </>
                                )}

                                {(dialog === "complete" ||
                                    dialog === "cancel") && (
                                    <>
                                        <h4>
                                            {dialog === "cancel"
                                                ? "Cancellation details"
                                                : "Completion details"}
                                        </h4>

                                        <label className="warranty-field">
                                            <span>
                                                {dialog === "cancel"
                                                    ? "Cancellation reason"
                                                    : "Completion notes (optional)"}
                                            </span>
                                            <textarea
                                                value={notes}
                                                required={dialog === "cancel"}
                                                maxLength={1000}
                                                rows={4}
                                                disabled={busy}
                                                onChange={(event) =>
                                                    setNotes(event.target.value)
                                                }
                                            />
                                        </label>
                                    </>
                                )}
                            </section>

                            <footer className="warranty-modal-actions">
                                <button
                                    type="button"
                                    className="warranty-secondary-button"
                                    disabled={busy}
                                    onClick={close}
                                >
                                    Close
                                </button>

                                <button
                                    type="submit"
                                    className={
                                        dialog === "cancel"
                                            ? "warranty-danger-button"
                                            : "warranty-primary-action"
                                    }
                                    disabled={
                                        busy ||
                                        (dialog === "complete" && !confirmed) ||
                                        (dialog === "assignment" && !assignedId)
                                    }
                                >
                                    {busy
                                        ? "Saving..."
                                        : dialog === "assignment"
                                            ? "Save assignment"
                                            : dialog === "cancel"
                                                ? "Confirm cancellation"
                                                : "Confirm handover"}
                                </button>
                            </footer>
                        </form>
                    </section>
                </div>,
                document.body
            )
            : null;

    return (
        <>
            <tr>
                <td>
                    <div className="transport-task-id">
                        <strong>{labels[task.type] || task.type}</strong>
                        <span>#{task._id.slice(-6).toUpperCase()}</span>
                    </div>
                </td>

                <td>
                    <div className="transport-device-cell">
                        <strong>{task.deviceLabel}</strong>
                        <span>{task.sourceLabel}</span>
                    </div>
                </td>

                {manager && (
                    <td>
                        <span>{task.contact.name}</span>
                        <small className="transport-cell-secondary">
                            {task.contact.phone}
                        </small>
                    </td>
                )}

                {manager && (
                    <td>
                        {task.assignedTo?.fullName || (
                            <span className="transport-unassigned">
                                Unassigned
                            </span>
                        )}
                    </td>
                )}

                <td>{date(task.createdAt)}</td>

                <td>
                    <span className={statusClass}>{task.status}</span>
                </td>

                <td>
                    <div className="transport-row-actions">
                        <button
                            type="button"
                            className="warranty-view-details"
                            onClick={() => open("view")}
                        >
                            View Details
                        </button>

                        {manager && pending && (
                            <button
                                type="button"
                                className="warranty-primary-action"
                                disabled={busy}
                                onClick={() => open("assignment")}
                            >
                                Assign
                            </button>
                        )}

                        {manager && pending && (
                            <button
                                type="button"
                                className="warranty-danger-button"
                                disabled={busy}
                                onClick={() => open("cancel")}
                            >
                                Cancel
                            </button>
                        )}

                        {role === "Delivery Staff" && pending && (
                            <button
                                type="button"
                                className="warranty-primary-action"
                                disabled={busy}
                                onClick={() => open("complete")}
                            >
                                Complete
                            </button>
                        )}
                    </div>
                </td>
            </tr>

            {viewModal}
            {actionModal}
        </>
    );
}