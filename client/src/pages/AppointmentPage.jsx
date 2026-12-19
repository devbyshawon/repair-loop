import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "../utils/authSession";
import { createAppointmentService } from "../services/appointmentService";
import "../styles/appointments.css";

const STAFF_ROLES = ["Manager", "Admin", "Technician"];
const MANAGEMENT_ROLES = ["Manager", "Admin"];

const formatDateTime = (value) => {
    if (!value) return "—";

    return new Intl.DateTimeFormat("en-BD", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Dhaka",
    }).format(new Date(value));
};

const localDateTimeValue = (value) => {
    const date = new Date(value);
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const getId = (value) => {
    if (!value) return "";
    return typeof value === "object" ? value._id || value.id || "" : value;
};

const getErrorMessage = (error) =>
    error?.response?.data?.message ||
    error?.message ||
    "Something went wrong. Please try again.";

const statusLabel = {
    BOOKED: "Booked",
    CANCELLED: "Cancelled",
    ATTENDED: "Attended",
    NO_SHOW: "Missed",
};

const AppointmentPage = () => {
    const session = getSession();
    const role = session?.user?.role;
    const isCustomer = role === "Customer";
    const isTechnician = role === "Technician";
    const isManagement = MANAGEMENT_ROLES.includes(role);
    const isStaff = STAFF_ROLES.includes(role);

    const api = useMemo(
        () => createAppointmentService(session?.token),
        [session?.token]
    );

    const [services, setServices] = useState([]);
    const [slots, setSlots] = useState([]);
    const [appointments, setAppointments] = useState([]);

    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const [statusFilter, setStatusFilter] = useState("");
    const [serviceFilter, setServiceFilter] = useState("");
    const [selectedSlot, setSelectedSlot] = useState("");
    const [description, setDescription] = useState("");

    const [showServiceForm, setShowServiceForm] = useState(false);
    const [showSlotForm, setShowSlotForm] = useState(false);
    const [rescheduleTarget, setRescheduleTarget] = useState(null);
    const [attendanceTarget, setAttendanceTarget] = useState(null);
    const [cancelTarget, setCancelTarget] = useState(null);

    const [serviceForm, setServiceForm] = useState({
        name: "",
        code: "",
        description: "",
        durationMinutes: "30",
    });

    const [slotForm, setSlotForm] = useState({
        serviceType: "",
        assignedPersonnel: "",
        startAt: "",
        endAt: "",
        capacity: "1",
    });

    const [replacementSlot, setReplacementSlot] = useState("");
    const [actionNote, setActionNote] = useState("");
    const [attendanceOutcome, setAttendanceOutcome] = useState("ATTENDED");

    const loadData = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const [serviceResult, appointmentResult, slotResult] =
                await Promise.all([
                    api.listServiceTypes(isManagement),
                    api.listAppointments({
                        page: 1,
                        limit: 50,
                        ...(statusFilter ? { status: statusFilter } : {}),
                    }),
                    isCustomer
                        ? api.listSlots(
                            serviceFilter
                                ? { serviceType: serviceFilter }
                                : {}
                        )
                        : Promise.resolve([]),
                ]);

            setServices(Array.isArray(serviceResult) ? serviceResult : []);
            setAppointments(
                appointmentResult?.appointments || []
            );

            if (isCustomer) {
                setSlots(Array.isArray(slotResult) ? slotResult : []);
            }
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        } finally {
            setLoading(false);
        }
    }, [api, isCustomer, isManagement, serviceFilter, statusFilter]);

    const loadStaffSlots = useCallback(async () => {
        if (!isStaff) return;

        try {
            const result = await api.listSlots();
            setSlots(Array.isArray(result) ? result : []);
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        }
    }, [api, isStaff]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    useEffect(() => {
        loadStaffSlots();
    }, [loadStaffSlots]);

    const resetMessages = () => {
        setError("");
        setNotice("");
    };

    const runAction = async (action, successMessage) => {
        resetMessages();
        setSubmitting(true);

        try {
            await action();
            setNotice(successMessage);
            await loadData();
            await loadStaffSlots();
            return true;
        } catch (requestError) {
            setError(getErrorMessage(requestError));
            return false;
        } finally {
            setSubmitting(false);
        }
    };

    const handleBook = async (event) => {
        event.preventDefault();

        if (!selectedSlot) {
            setError("Please select an available appointment slot.");
            return;
        }

        const success = await runAction(
            () => api.bookAppointment({
                slotId: selectedSlot,
                deviceDescription: description,
            }),
            "Your appointment has been booked successfully."
        );

        if (success) {
            setSelectedSlot("");
            setDescription("");
        }
    };

    const handleCreateService = async (event) => {
        event.preventDefault();

        const success = await runAction(
            () => api.createServiceType({
                ...serviceForm,
                durationMinutes: Number(serviceForm.durationMinutes),
            }),
            "Appointment service created successfully."
        );

        if (success) {
            setServiceForm({
                name: "",
                code: "",
                description: "",
                durationMinutes: "30",
            });
            setShowServiceForm(false);
        }
    };

    const handleCreateSlot = async (event) => {
        event.preventDefault();

        const body = {
            serviceType: slotForm.serviceType,
            startAt: new Date(slotForm.startAt).toISOString(),
            endAt: new Date(slotForm.endAt).toISOString(),
            capacity: Number(slotForm.capacity),
        };

        if (isManagement) {
            body.assignedPersonnel = slotForm.assignedPersonnel.trim();
        }

        const success = await runAction(
            () => api.createSlot(body),
            "Appointment slot created successfully."
        );

        if (success) {
            setSlotForm({
                serviceType: "",
                assignedPersonnel: "",
                startAt: "",
                endAt: "",
                capacity: "1",
            });
            setShowSlotForm(false);
        }
    };

    const handleCancel = async (event) => {
        event.preventDefault();

        const success = await runAction(
            () => api.cancelAppointment(cancelTarget._id, {
                reason: actionNote,
            }),
            "Appointment cancelled successfully."
        );

        if (success) {
            setCancelTarget(null);
            setActionNote("");
        }
    };

    const openReschedule = async (appointment) => {
        resetMessages();
        setRescheduleTarget(appointment);
        setReplacementSlot("");
        setActionNote("");

        try {
            const result = await api.listSlots({
                serviceType: getId(appointment.serviceType),
            });

            setSlots(Array.isArray(result) ? result : []);
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        }
    };

    const handleReschedule = async (event) => {
        event.preventDefault();

        if (!replacementSlot) {
            setError("Please choose a replacement slot.");
            return;
        }

        const success = await runAction(
            () => api.rescheduleAppointment(rescheduleTarget._id, {
                newSlotId: replacementSlot,
                note: actionNote,
            }),
            "Appointment rescheduled successfully."
        );

        if (success) {
            setRescheduleTarget(null);
            setReplacementSlot("");
            setActionNote("");
        }
    };

    const handleAttendance = async (event) => {
        event.preventDefault();

        const success = await runAction(
            () => api.recordAttendance(attendanceTarget._id, {
                outcome: attendanceOutcome,
                note: actionNote,
            }),
            "Appointment attendance recorded."
        );

        if (success) {
            setAttendanceTarget(null);
            setActionNote("");
            setAttendanceOutcome("ATTENDED");
        }
    };

    const handleSlotStatus = async (slot) => {
        const nextStatus = slot.status === "OPEN" ? "CLOSED" : "OPEN";

        await runAction(
            () => api.updateSlot(slot._id, { status: nextStatus }),
            `Slot ${nextStatus.toLowerCase()} successfully.`
        );
    };

    const handleServiceStatus = async (service) => {
        await runAction(
            () => api.updateServiceType(service._id, {
                isActive: !service.isActive,
            }),
            `Service ${service.isActive ? "deactivated" : "activated"} successfully.`
        );
    };

    const filteredSlots = useMemo(
        () => slots.filter((slot) => {
            if (rescheduleTarget) {
                return (
                    getId(slot.serviceType) ===
                        getId(rescheduleTarget.serviceType) &&
                    slot._id !== getId(rescheduleTarget.slot)
                );
            }

            return true;
        }),
        [slots, rescheduleTarget]
    );

    if (!session || !isCustomer && !isStaff) {
        return (
            <main className="appointment-page">
                <div className="appointment-empty">
                    You do not have permission to access appointments.
                </div>
            </main>
        );
    }

    return (
        <main className="appointment-page">
            <header className="appointment-header">
                <div>
                    <span className="appointment-eyebrow">REPAIRLOOP SERVICES</span>
                    <h1>{isCustomer ? "My Appointments" : "Appointment Management"}</h1>
                    <p>
                        {isCustomer
                            ? "Book an inspection, manage your bookings and check appointment details."
                            : "Manage appointment services, availability and attendance."}
                    </p>
                </div>

                <button
                    type="button"
                    className="appointment-secondary-btn"
                    onClick={() => {
                        loadData();
                        loadStaffSlots();
                    }}
                    disabled={loading}
                >
                    Refresh
                </button>
            </header>

            {error && <div className="appointment-alert error">{error}</div>}
            {notice && <div className="appointment-alert success">{notice}</div>}

            {isCustomer && (
                <section className="appointment-panel">
                    <div className="appointment-section-heading">
                        <div>
                            <h2>Book an appointment</h2>
                            <p>Choose a service and an available time slot.</p>
                        </div>
                    </div>

                    <form className="appointment-form" onSubmit={handleBook}>
                        <label className="appointment-field">
                            <span>Service type</span>
                            <select
                                value={serviceFilter}
                                onChange={(event) => {
                                    setServiceFilter(event.target.value);
                                    setSelectedSlot("");
                                }}
                            >
                                <option value="">All available services</option>
                                {services.map((service) => (
                                    <option key={service._id} value={service._id}>
                                        {service.name} ({service.durationMinutes} min)
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="appointment-field">
                            <span>Available appointment slot</span>
                            <select
                                value={selectedSlot}
                                onChange={(event) => setSelectedSlot(event.target.value)}
                                required
                            >
                                <option value="">Choose a slot</option>
                                {slots.map((slot) => (
                                    <option key={slot._id} value={slot._id}>
                                        {slot.serviceType?.name || "Service"} —{" "}
                                        {formatDateTime(slot.startAt)} —{" "}
                                        {slot.capacity - slot.bookedCount} spot(s) left
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="appointment-field full">
                            <span>Describe your device problem</span>
                            <textarea
                                value={description}
                                onChange={(event) => setDescription(event.target.value)}
                                minLength={5}
                                maxLength={1000}
                                rows={4}
                                placeholder="Describe the device and the issue you want inspected..."
                                required
                            />
                        </label>

                        <div className="appointment-form-actions">
                            <button
                                className="appointment-primary-btn"
                                type="submit"
                                disabled={submitting || !selectedSlot}
                            >
                                {submitting ? "Booking..." : "Confirm appointment"}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {isManagement && (
                <section className="appointment-panel">
                    <div className="appointment-section-heading">
                        <div>
                            <h2>Appointment services</h2>
                            <p>Configure the services customers can book.</p>
                        </div>

                        <button
                            type="button"
                            className="appointment-primary-btn"
                            onClick={() => setShowServiceForm((value) => !value)}
                        >
                            {showServiceForm ? "Close form" : "Add service"}
                        </button>
                    </div>

                    
                    {/* CREATE SERVICE MODAL */}
                    {showServiceForm && (
                        <div
                            className="appointment-modal-backdrop"
                            onMouseDown={(event) => {
                                if (event.target === event.currentTarget) {
                                    setShowServiceForm(false);
                                }
                            }}
                        >
                            <form
                                className="appointment-modal"
                                onSubmit={handleCreateService}
                            >
                                <div className="appointment-modal-header">
                                    <div>
                                        <span className="appointment-eyebrow">SERVICE CONFIGURATION</span>
                                        <h2>Create appointment service</h2>
                                    </div>
                                    <button
                                        type="button"
                                        aria-label="Close"
                                        onClick={() => setShowServiceForm(false)}
                                    >
                                        ×
                                    </button>
                                </div>

                                <label className="appointment-field">
                                    <span>Service name</span>
                                    <input
                                        value={serviceForm.name}
                                        onChange={(event) => setServiceForm({
                                            ...serviceForm,
                                            name: event.target.value,
                                        })}
                                        minLength={2}
                                        maxLength={100}
                                        required
                                    />
                                </label>

                                <label className="appointment-field">
                                    <span>Service code</span>
                                    <input
                                        value={serviceForm.code}
                                        onChange={(event) => setServiceForm({
                                            ...serviceForm,
                                            code: event.target.value.toUpperCase(),
                                        })}
                                        minLength={2}
                                        maxLength={30}
                                        pattern="[A-Za-z0-9_-]+"
                                        required
                                    />
                                </label>

                                <label className="appointment-field">
                                    <span>Duration (minutes)</span>
                                    <input
                                        type="number"
                                        min="5"
                                        max="480"
                                        value={serviceForm.durationMinutes}
                                        onChange={(event) => setServiceForm({
                                            ...serviceForm,
                                            durationMinutes: event.target.value,
                                        })}
                                        required
                                    />
                                </label>

                                <label className="appointment-field">
                                    <span>Description</span>
                                    <textarea
                                        rows={3}
                                        maxLength={1000}
                                        value={serviceForm.description}
                                        onChange={(event) => setServiceForm({
                                            ...serviceForm,
                                            description: event.target.value,
                                        })}
                                    />
                                </label>

                                <div className="appointment-modal-actions">
                                    <button
                                        type="button"
                                        className="appointment-secondary-btn"
                                        onClick={() => setShowServiceForm(false)}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="appointment-primary-btn"
                                        disabled={submitting}
                                    >
                                        {submitting ? "Creating..." : "Create service"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}

                    {/* CREATE SLOT MODAL */}
                    {showSlotForm && (
                        <div
                            className="appointment-modal-backdrop"
                            onMouseDown={(event) => {
                                if (event.target === event.currentTarget) {
                                    setShowSlotForm(false);
                                }
                            }}
                        >
                            <form
                                className="appointment-modal"
                                onSubmit={handleCreateSlot}
                            >
                                <div className="appointment-modal-header">
                                    <div>
                                        <span className="appointment-eyebrow">SCHEDULE CONFIGURATION</span>
                                        <h2>Create appointment slot</h2>
                                    </div>
                                    <button
                                        type="button"
                                        aria-label="Close"
                                        onClick={() => setShowSlotForm(false)}
                                    >
                                        ×
                                    </button>
                                </div>

                                <label className="appointment-field">
                                    <span>Service type</span>
                                    <select
                                        value={slotForm.serviceType}
                                        onChange={(event) => setSlotForm({
                                            ...slotForm,
                                            serviceType: event.target.value,
                                        })}
                                        required
                                    >
                                        <option value="">Choose service</option>
                                        {services
                                            .filter((service) => service.isActive)
                                            .map((service) => (
                                                <option key={service._id} value={service._id}>
                                                    {service.name}
                                                </option>
                                            ))}
                                    </select>
                                </label>

                                {isManagement && (
                                    <label className="appointment-field">
                                        <span>Assigned technician ID</span>
                                        <input
                                            value={slotForm.assignedPersonnel}
                                            onChange={(event) => setSlotForm({
                                                ...slotForm,
                                                assignedPersonnel: event.target.value,
                                            })}
                                            placeholder="Technician MongoDB ObjectId"
                                            required
                                        />
                                        <small>
                                            Enter the ID of an active Technician account.
                                        </small>
                                    </label>
                                )}

                                <label className="appointment-field">
                                    <span>Start date and time</span>
                                    <input
                                        type="datetime-local"
                                        value={slotForm.startAt}
                                        onChange={(event) => setSlotForm({
                                            ...slotForm,
                                            startAt: event.target.value,
                                        })}
                                        required
                                    />
                                </label>

                                <label className="appointment-field">
                                    <span>End date and time</span>
                                    <input
                                        type="datetime-local"
                                        value={slotForm.endAt}
                                        onChange={(event) => setSlotForm({
                                            ...slotForm,
                                            endAt: event.target.value,
                                        })}
                                        required
                                    />
                                </label>

                                <label className="appointment-field">
                                    <span>Slot capacity</span>
                                    <input
                                        type="number"
                                        min="1"
                                        max="1000"
                                        value={slotForm.capacity}
                                        onChange={(event) => setSlotForm({
                                            ...slotForm,
                                            capacity: event.target.value,
                                        })}
                                        required
                                    />
                                </label>

                                <div className="appointment-modal-actions">
                                    <button
                                        type="button"
                                        className="appointment-secondary-btn"
                                        onClick={() => setShowSlotForm(false)}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="appointment-primary-btn"
                                        disabled={submitting}
                                    >
                                        {submitting ? "Saving..." : "Create slot"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}

                    <div className="appointment-service-list">
                        {services.map((service) => (
                            <article className="appointment-service-card" key={service._id}>
                                <div>
                                    <strong>{service.name}</strong>
                                    <span>{service.code} · {service.durationMinutes} minutes</span>
                                    {service.description && <p>{service.description}</p>}
                                </div>

                                <div className="appointment-service-actions">
                                    <span className={`appointment-status ${service.isActive ? "active" : "inactive"}`}>
                                        {service.isActive ? "Active" : "Inactive"}
                                    </span>
                                    <button
                                        type="button"
                                        className="appointment-text-btn"
                                        onClick={() => handleServiceStatus(service)}
                                    >
                                        {service.isActive ? "Deactivate" : "Activate"}
                                    </button>
                                </div>
                            </article>
                        ))}
                        {!services.length && <p className="appointment-muted">No services found.</p>}
                    </div>
                </section>
            )}

            {isStaff && (
                <section className="appointment-panel">
                    <div className="appointment-section-heading">
                        <div>
                            <h2>Appointment slots</h2>
                            <p>Create and manage appointment availability.</p>
                        </div>

                        <button
                            type="button"
                            className="appointment-primary-btn"
                            onClick={() => setShowSlotForm((value) => !value)}
                        >
                            {showSlotForm ? "Close form" : "Create slot"}
                        </button>
                    </div>

                    {showSlotForm && (
                        <form className="appointment-form" onSubmit={handleCreateSlot}>
                            <label className="appointment-field">
                                <span>Service type</span>
                                <select
                                    value={slotForm.serviceType}
                                    onChange={(event) => setSlotForm({
                                        ...slotForm,
                                        serviceType: event.target.value,
                                    })}
                                    required
                                >
                                    <option value="">Choose service</option>
                                    {services.filter((service) => service.isActive).map((service) => (
                                        <option key={service._id} value={service._id}>
                                            {service.name}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            {isManagement && (
                                <label className="appointment-field">
                                    <span>Assigned technician ID</span>
                                    <input
                                        value={slotForm.assignedPersonnel}
                                        onChange={(event) => setSlotForm({
                                            ...slotForm,
                                            assignedPersonnel: event.target.value,
                                        })}
                                        placeholder="Technician MongoDB ObjectId"
                                        required
                                    />
                                    <small>Enter the ID of an active Technician account.</small>
                                </label>
                            )}

                            <label className="appointment-field">
                                <span>Start date and time</span>
                                <input
                                    type="datetime-local"
                                    value={slotForm.startAt}
                                    onChange={(event) => setSlotForm({
                                        ...slotForm,
                                        startAt: event.target.value,
                                    })}
                                    required
                                />
                            </label>

                            <label className="appointment-field">
                                <span>End date and time</span>
                                <input
                                    type="datetime-local"
                                    value={slotForm.endAt}
                                    onChange={(event) => setSlotForm({
                                        ...slotForm,
                                        endAt: event.target.value,
                                    })}
                                    required
                                />
                            </label>

                            <label className="appointment-field">
                                <span>Slot capacity</span>
                                <input
                                    type="number"
                                    min="1"
                                    max="1000"
                                    value={slotForm.capacity}
                                    onChange={(event) => setSlotForm({
                                        ...slotForm,
                                        capacity: event.target.value,
                                    })}
                                    required
                                />
                            </label>

                            <div className="appointment-form-actions">
                                <button
                                    type="submit"
                                    className="appointment-primary-btn"
                                    disabled={submitting}
                                >
                                    Save slot
                                </button>
                            </div>
                        </form>
                    )}

                    <div className="appointment-table-wrap">
                        <table className="appointment-table">
                            <thead>
                                <tr>
                                    <th>Service</th>
                                    <th>Start</th>
                                    <th>End</th>
                                    <th>Technician</th>
                                    <th>Capacity</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {slots.map((slot) => (
                                    <tr key={slot._id}>
                                        <td>{slot.serviceType?.name || "—"}</td>
                                        <td>{formatDateTime(slot.startAt)}</td>
                                        <td>{formatDateTime(slot.endAt)}</td>
                                        <td>{slot.assignedPersonnel?.fullName || "Assigned technician"}</td>
                                        <td>{slot.bookedCount} / {slot.capacity}</td>
                                        <td>
                                            <span className={`appointment-status ${slot.status === "OPEN" ? "active" : "inactive"}`}>
                                                {slot.status}
                                            </span>
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                className="appointment-text-btn"
                                                onClick={() => handleSlotStatus(slot)}
                                                disabled={slot.bookedCount > 0 && slot.status === "OPEN"}
                                                title={slot.bookedCount > 0 ? "A slot with bookings cannot be closed." : ""}
                                            >
                                                {slot.status === "OPEN" ? "Close" : "Reopen"}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {!slots.length && (
                                    <tr><td colSpan="7" className="appointment-table-empty">No slots found.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            <section className="appointment-panel">
                <div className="appointment-section-heading">
                    <div>
                        <h2>{isCustomer ? "My booking history" : "Appointments"}</h2>
                        <p>
                            {isCustomer
                                ? "Review your upcoming and previous appointments."
                                : "Review bookings and update attendance when appropriate."}
                        </p>
                    </div>

                    <label className="appointment-filter">
                        <span>Status</span>
                        <select
                            value={statusFilter}
                            onChange={(event) => setStatusFilter(event.target.value)}
                        >
                            <option value="">All statuses</option>
                            <option value="BOOKED">Booked</option>
                            <option value="CANCELLED">Cancelled</option>
                            <option value="ATTENDED">Attended</option>
                            <option value="NO_SHOW">Missed</option>
                        </select>
                    </label>
                </div>

                {loading ? (
                    <div className="appointment-empty">Loading appointments...</div>
                ) : (
                    <div className="appointment-table-wrap">
                        <table className="appointment-table">
                            <thead>
                                <tr>
                                    <th>Appointment</th>
                                    {!isCustomer && <th>Customer</th>}
                                    <th>Service</th>
                                    <th>Schedule</th>
                                    <th>Technician</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {appointments.map((appointment) => {
                                    const canAct = appointment.status === "BOOKED";

                                    return (
                                        <tr key={appointment._id}>
                                            <td>
                                                <strong>{appointment.appointmentNumber}</strong>
                                                <small>{appointment.deviceDescription}</small>
                                            </td>
                                            {!isCustomer && (
                                                <td>
                                                    {appointment.customer?.fullName || "—"}
                                                    <small>{appointment.customer?.email || ""}</small>
                                                </td>
                                            )}
                                            <td>{appointment.serviceType?.name || "—"}</td>
                                            <td>{formatDateTime(appointment.slot?.startAt)}</td>
                                            <td>{appointment.assignedPersonnel?.fullName || "—"}</td>
                                            <td>
                                                <span className={`appointment-status ${appointment.status === "BOOKED" ? "active" : "inactive"}`}>
                                                    {statusLabel[appointment.status] || appointment.status}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="appointment-action-group">
                                                    {canAct && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="appointment-text-btn"
                                                                onClick={() => openReschedule(appointment)}
                                                            >
                                                                Reschedule
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="appointment-text-btn danger"
                                                                onClick={() => {
                                                                    setCancelTarget(appointment);
                                                                    setActionNote("");
                                                                }}
                                                            >
                                                                Cancel
                                                            </button>
                                                            {!isCustomer && (
                                                                <button
                                                                    type="button"
                                                                    className="appointment-text-btn"
                                                                    onClick={() => {
                                                                        setAttendanceTarget(appointment);
                                                                        setActionNote("");
                                                                    }}
                                                                >
                                                                    Attendance
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}

                                {!appointments.length && (
                                    <tr>
                                        <td colSpan={isCustomer ? "6" : "7"} className="appointment-table-empty">
                                            No appointments found.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {cancelTarget && (
                <div className="appointment-modal-backdrop">
                    <form className="appointment-modal" onSubmit={handleCancel}>
                        <div className="appointment-modal-header">
                            <h2>Cancel appointment</h2>
                            <button type="button" onClick={() => setCancelTarget(null)}>×</button>
                        </div>
                        <p>Cancel {cancelTarget.appointmentNumber}?</p>
                        <label className="appointment-field">
                            <span>Reason (optional)</span>
                            <textarea
                                rows={3}
                                maxLength={500}
                                value={actionNote}
                                onChange={(event) => setActionNote(event.target.value)}
                            />
                        </label>
                        <div className="appointment-modal-actions">
                            <button type="button" className="appointment-secondary-btn" onClick={() => setCancelTarget(null)}>Keep appointment</button>
                            <button type="submit" className="appointment-danger-btn" disabled={submitting}>Confirm cancellation</button>
                        </div>
                    </form>
                </div>
            )}

            {rescheduleTarget && (
                <div className="appointment-modal-backdrop">
                    <form className="appointment-modal" onSubmit={handleReschedule}>
                        <div className="appointment-modal-header">
                            <h2>Reschedule appointment</h2>
                            <button type="button" onClick={() => setRescheduleTarget(null)}>×</button>
                        </div>
                        <p>Choose another available slot for {rescheduleTarget.appointmentNumber}.</p>
                        <label className="appointment-field">
                            <span>Replacement slot</span>
                            <select
                                value={replacementSlot}
                                onChange={(event) => setReplacementSlot(event.target.value)}
                                required
                            >
                                <option value="">Choose a replacement</option>
                                {filteredSlots.map((slot) => (
                                    <option key={slot._id} value={slot._id}>
                                        {formatDateTime(slot.startAt)} ·{" "}
                                        {slot.capacity - slot.bookedCount} spot(s) left
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="appointment-field">
                            <span>Note (optional)</span>
                            <textarea
                                rows={3}
                                maxLength={500}
                                value={actionNote}
                                onChange={(event) => setActionNote(event.target.value)}
                            />
                        </label>
                        <div className="appointment-modal-actions">
                            <button type="button" className="appointment-secondary-btn" onClick={() => setRescheduleTarget(null)}>Back</button>
                            <button type="submit" className="appointment-primary-btn" disabled={submitting || !replacementSlot}>Confirm reschedule</button>
                        </div>
                    </form>
                </div>
            )}

            {attendanceTarget && (
                <div className="appointment-modal-backdrop">
                    <form className="appointment-modal" onSubmit={handleAttendance}>
                        <div className="appointment-modal-header">
                            <h2>Record attendance</h2>
                            <button type="button" onClick={() => setAttendanceTarget(null)}>×</button>
                        </div>
                        <p>{attendanceTarget.appointmentNumber}</p>
                        <label className="appointment-field">
                            <span>Attendance result</span>
                            <select
                                value={attendanceOutcome}
                                onChange={(event) => setAttendanceOutcome(event.target.value)}
                            >
                                <option value="ATTENDED">Attended</option>
                                <option value="NO_SHOW">Missed appointment</option>
                            </select>
                        </label>
                        <label className="appointment-field">
                            <span>Note (optional)</span>
                            <textarea
                                rows={3}
                                maxLength={500}
                                value={actionNote}
                                onChange={(event) => setActionNote(event.target.value)}
                            />
                        </label>
                        <div className="appointment-modal-actions">
                            <button type="button" className="appointment-secondary-btn" onClick={() => setAttendanceTarget(null)}>Back</button>
                            <button type="submit" className="appointment-primary-btn" disabled={submitting}>Save attendance</button>
                        </div>
                    </form>
                </div>
            )}
        </main>
    );
};

export default AppointmentPage;