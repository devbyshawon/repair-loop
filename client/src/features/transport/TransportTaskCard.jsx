import { useState } from "react";
import TransportMap from "./TransportMap";

const labels = {
  RepairPickup: "Repair-device pickup",
  RepairReturn: "Repair-device return",
  LoanDelivery: "Loan-device delivery",
  LoanCollection: "Loan-device collection",
};

const date = (value) =>
  value ? new Date(value).toLocaleString("en-GB") : "Not recorded";

const arrivalText = (task) =>
  ["RepairPickup", "LoanCollection"].includes(task.type)
    ? "The device has physically arrived at the repair centre."
    : "The device has been physically handed over to the customer at the confirmed address.";

const statusClass = (status) => {
  const variants = {
    Pending: "intake-status-pending",
    Completed: "intake-status-completed",
  };

  return `intake-status ${variants[status] || ""}`.trim();
};

export default function TransportTaskCard({
  task,
  role,
  staff,
  busy,
  onAction,
}) {
  const manager = ["Manager", "Admin"].includes(role);

  const [assignedId, setAssignedId] = useState(
    task.assignedTo?._id || ""
  );
  const [dialog, setDialog] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [dialogError, setDialogError] = useState("");

  const pending = task.status === "Pending";

  function open(kind) {
    setNotes("");
    setConfirmed(false);
    setDialogError("");
    setDialog(kind);
  }

  async function submit(event) {
    event.preventDefault();

    const kind = dialog;

    const result = await onAction(
      task,
      kind,
      kind === "cancel" ? { reason: notes } : { notes }
    );

    if (result.ok) {
      setDialog("");
    } else {
      setDialogError(result.message);
    }
  }

  return (
    <>
      <article className="repair-list-card">
        <div className="repair-list-heading">
          <div>
            <h3>{labels[task.type]}</h3>

            <span className={statusClass(task.status)}>
              {task.status}
            </span>
          </div>
        </div>

        <div className="repair-assessment-card">
          <h4 className="intake-section-heading">
            Device and source
          </h4>
          <p>{task.deviceLabel}</p>
          <p>{task.sourceLabel}</p>
        </div>

        <div className="repair-assessment-card">
          <h4 className="intake-section-heading">
            Contact and location
          </h4>

          <p>
            <strong>Contact:</strong> {task.contact.name} ·{" "}
            {task.contact.phone}
          </p>

          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            <strong>Confirmed address:</strong> {task.location.address}
          </p>

          <p>
            <strong>Pin:</strong>{" "}
            {task.location.latitude.toFixed(6)},{" "}
            {task.location.longitude.toFixed(6)}
          </p>

          <button
            type="button"
            className="repair-secondary-btn"
            onClick={() => setDialog("map")}
          >
            View saved pin
          </button>
        </div>

        <div className="repair-assessment-card">
          <h4 className="intake-section-heading">
            Task details
          </h4>

          <p>
            <strong>Assigned to:</strong>{" "}
            {task.assignedTo?.fullName ||
              "Awaiting manager assignment"}
          </p>

          <p>
            <strong>Requested:</strong> {date(task.createdAt)}
          </p>

          {task.completedAt && (
            <p>
              <strong>Completed:</strong> {date(task.completedAt)}
            </p>
          )}

          {task.cancelledAt && (
            <p>
              <strong>Cancelled:</strong> {date(task.cancelledAt)} ·{" "}
              {task.cancellationReason}
            </p>
          )}
        </div>

        {pending && task.type === "LoanDelivery" && (
          <div className="f4-alert-info">
            F4 staff must record the loan issue, handover condition and
            due date before this delivery can be completed.
          </div>
        )}

        {task.type === "LoanCollection" && (
          <div className="f4-alert-info">
            Collection completion records arrival at the centre. F4
            inspection and acceptance control when the device becomes
            available again.
          </div>
        )}

        {pending && manager && (
          <form
            className="repair-form-grid"
            onSubmit={(event) => {
              event.preventDefault();
              onAction(task, "assignment", {
                deliveryStaffId: assignedId,
              });
            }}
          >
            <div className="repair-field f4-field-full">
              <label htmlFor={`staff-${task._id}`}>
                Assign Delivery Staff
              </label>

              <select
                id={`staff-${task._id}`}
                value={assignedId}
                disabled={busy}
                required
                onChange={(event) => setAssignedId(event.target.value)}
              >
                <option value="" disabled>
                  Select Delivery Staff
                </option>

                {task.assignedTo &&
                  !staff.some(
                    (person) => person._id === task.assignedTo._id
                  ) && (
                    <option value={task.assignedTo._id} disabled>
                      {task.assignedTo.fullName} · no longer eligible
                    </option>
                  )}

                {staff.map((person) => (
                  <option key={person._id} value={person._id}>
                    {person.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="submit"
                className="repair-primary-btn"
                disabled={busy || !assignedId}
              >
                Assign
              </button>

              <button
                type="button"
                className="repair-secondary-btn"
                disabled={busy}
                onClick={() => open("cancel")}
              >
                Cancel task
              </button>
            </div>
          </form>
        )}

        {pending && role === "Delivery Staff" && (
          <button
            type="button"
            className="repair-primary-btn"
            disabled={busy}
            onClick={() => open("complete")}
          >
            Record completed handover
          </button>
        )}

        <details>
          <summary>Task history ({task.history.length})</summary>

          <div>
            {task.history.map((item, index) => (
              <div key={index}>
                <p>
                  <strong>{item.action}</strong> · {date(item.at)}
                </p>

                {item.notes && (
                  <p
                    style={{
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {item.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        </details>
      </article>

      {dialog === "map" && (
        <div
          className="intake-modal-backdrop"
          onClick={() => setDialog("")}
        >
          <section
            className="repair-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`transport-map-title-${task._id}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="repair-modal-header">
              <h3 id={`transport-map-title-${task._id}`}>
                Saved location · {labels[task.type]}
              </h3>

              <button
                type="button"
                className="repair-modal-close"
                onClick={() => setDialog("")}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="repair-modal-content">
              <TransportMap
                latitude={task.location.latitude}
                longitude={task.location.longitude}
                readOnly
              />

              <p style={{ whiteSpace: "pre-wrap" }}>
                {task.location.address}
              </p>
            </div>

            <div className="repair-modal-footer">
              <button
                type="button"
                className="repair-secondary-btn"
                onClick={() => setDialog("")}
              >
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      {["complete", "cancel"].includes(dialog) && (
        <div
          className="intake-modal-backdrop"
          onClick={() => !busy && setDialog("")}
        >
          <section
            className="repair-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`transport-action-title-${task._id}`}
            onClick={(event) => event.stopPropagation()}
          >
            <form onSubmit={submit}>
              <div className="repair-modal-header">
                <h3 id={`transport-action-title-${task._id}`}>
                  {dialog === "cancel"
                    ? "Cancel pending task"
                    : "Confirm physical handover"}
                </h3>

                <button
                  type="button"
                  className="repair-modal-close"
                  disabled={busy}
                  onClick={() => setDialog("")}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <div className="repair-modal-content">
                {dialogError && (
                  <div className="f4-alert-error">{dialogError}</div>
                )}

                {dialog === "complete" && (
                  <>
                    <div className="f4-alert-info">
                      {arrivalText(task)}
                    </div>

                    <label className="repair-field">
                      <span>
                        <input
                          type="checkbox"
                          required
                          checked={confirmed}
                          disabled={busy}
                          onChange={(event) =>
                            setConfirmed(event.target.checked)
                          }
                        />{" "}
                        I confirm this physical handover is complete.
                      </span>
                    </label>
                  </>
                )}

                <div className="repair-field">
                  <label htmlFor={`transport-notes-${task._id}`}>
                    {dialog === "cancel"
                      ? "Cancellation reason"
                      : "Completion notes (optional)"}
                  </label>

                  <textarea
                    id={`transport-notes-${task._id}`}
                    value={notes}
                    required={dialog === "cancel"}
                    maxLength={1000}
                    rows={3}
                    disabled={busy}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                </div>
              </div>

              <div className="repair-modal-footer">
                <button
                  type="button"
                  className="repair-secondary-btn"
                  disabled={busy}
                  onClick={() => setDialog("")}
                >
                  Back
                </button>

                <button
                  type="submit"
                  className="repair-primary-btn"
                  disabled={
                    busy ||
                    (dialog === "complete" && !confirmed)
                  }
                >
                  {busy ? "Saving..." : "Confirm"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}