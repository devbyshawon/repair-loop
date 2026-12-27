import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "../utils/authSession";
import { createAppointmentService } from "../services/appointmentService";

import "../styles/repair-warranty.css";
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
    const [totalAppointments, setTotalAppointments] = useState(0);

    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const [statusFilter, setStatusFilter] = useState("");
    const [serviceFilter, setServiceFilter] = useState("");

    const [selectedSlot, setSelectedSlot] = useState("");
    const [description, setDescription] = useState("");

    const [showBookingForm, setShowBookingForm] = useState(false);
    const [showServiceForm, setShowServiceForm] = useState(false);
    const [showSlotForm, setShowSlotForm] = useState(false);

    const [rescheduleTarget, setRescheduleTarget] = useState(null);
    const [attendanceTarget, setAttendanceTarget] = useState(null);
    const [cancelTarget, setCancelTarget] = useState(null);

    const [technicians, setTechnicians] = useState([]);
    const [techniciansLoading, setTechniciansLoading] = useState(false);
    const [techniciansError, setTechniciansError] = useState("");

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

            const appointmentRows =
                appointmentResult?.appointments || [];

            setAppointments(appointmentRows);
            setTotalAppointments(
                appointmentResult?.total ??
                appointmentResult?.totalAppointments ??
                appointmentRows.length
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

    useEffect(() => {
        if (!isManagement || !session?.token) {
            setTechnicians([]);
            return;
        }

        let isMounted = true;

        const loadTechnicians = async () => {
            setTechniciansLoading(true);
            setTechniciansError("");

            try {
                const data = await createAppointmentService(
                    session.token
                ).listTechnicians();

                if (isMounted) {
                    setTechnicians(Array.isArray(data) ? data : []);
                }
            } catch (error) {
                if (isMounted) {
                    setTechnicians([]);
                    setTechniciansError(
                        error.message || "Unable to load technicians."
                    );
                }
            } finally {
                if (isMounted) {
                    setTechniciansLoading(false);
                }
            }
        };

        loadTechnicians();

        return () => {
            isMounted = false;
        };
    }, [isManagement, session?.token]);

    const resetMessages = () => {
        setError("");
        setNotice("");
    };

    const refreshPage = () => {
        loadData();
        loadStaffSlots();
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
            setServiceFilter("");
            setShowBookingForm(false);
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

    const availableBookingSlots = useMemo(
        () => slots.filter((slot) =>
            slot.status === "OPEN" &&
            slot.bookedCount < slot.capacity
        ),
        [slots]
    );

    if (!session || (!isCustomer && !isStaff)) {
        return (
            <main className="warranty-page appointment-page">
                <div className="appointment-empty">
                    You do not have permission to access appointments.
                </div>
            </main>
        );
    }

    return (
        <main className="warranty-page appointment-page">
            <div className="warranty-page-inner">

                {/* PAGE HEADER */}
                <header className="warranty-page-header appointment-page-header">
                    <div className="warranty-page-heading">
                        <h1>
                            {isCustomer
                                ? "My Appointments"
                                : "Appointment Management"}
                        </h1>

                        <p>
                            {isCustomer
                                ? "Book an inspection, manage your bookings and check appointment details."
                                : "Manage appointment services, availability and attendance."}
                        </p>
                    </div>

                    <div className="warranty-header-actions">
                        {isCustomer && (
                            <button
                                type="button"
                                className="warranty-primary-action"
                                onClick={() => {
                                    resetMessages();
                                    setShowBookingForm(true);
                                }}
                            >
                                Book an Appointment
                            </button>
                        )}
                    </div>
                </header>

                {/* ALERTS */}
                {error && (
                    <div className="warranty-alert warranty-alert-error">
                        {error}
                        <button
                            type="button"
                            aria-label="Dismiss error"
                            onClick={() => setError("")}
                        >
                            ×
                        </button>
                    </div>
                )}

                {notice && (
                    <div className="warranty-alert warranty-alert-success">
                        {notice}
                        <button
                            type="button"
                            aria-label="Dismiss notification"
                            onClick={() => setNotice("")}
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* APPOINTMENT SERVICES */}
                {isManagement && (
                    <section className="customer-panel appointments-panel">
                        <div className="customer-panel-heading">
                            <div>
                                <h2>Appointment Services</h2>
                                <p>
                                    Configure the services customers can book.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="warranty-primary-action"
                                onClick={() => {
                                    resetMessages();
                                    setShowServiceForm(true);
                                }}
                            >
                                Add Service
                            </button>
                        </div>

                        <div className="warranty-table-wrap">
                            <table className="warranty-table appointment-table">
                                <thead>
                                    <tr>
                                        <th>Service</th>
                                        <th>Code</th>
                                        <th>Duration</th>
                                        <th>Description</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {services.map((service) => (
                                        <tr key={service._id}>
                                            <td data-label="Service">
                                                <strong>{service.name}</strong>
                                            </td>

                                            <td data-label="Code">
                                                {service.code}
                                            </td>

                                            <td data-label="Duration">
                                                {service.durationMinutes} min
                                            </td>

                                            <td data-label="Description">
                                                {service.description || "—"}
                                            </td>

                                            <td data-label="Status">
                                                <span
                                                    className={`warranty-status ${
                                                        service.isActive
                                                            ? "warranty-status-resolved"
                                                            : "warranty-status-closed"
                                                    }`}
                                                >
                                                    {service.isActive
                                                        ? "Active"
                                                        : "Inactive"}
                                                </span>
                                            </td>

                                            <td data-label="Action">
                                                <button
                                                    type="button"
                                                    className="appointment-text-btn"
                                                    onClick={() => handleServiceStatus(service)}
                                                    disabled={submitting}
                                                >
                                                    {service.isActive
                                                        ? "Deactivate"
                                                        : "Activate"}
                                                </button>
                                            </td>
                                        </tr>
                                    ))}

                                    {!services.length && (
                                        <tr>
                                            <td
                                                colSpan="6"
                                                className="appointment-table-empty"
                                            >
                                                No services found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {/* APPOINTMENT SLOTS */}
                {isStaff && (
                    <section className="customer-panel appointments-panel">
                        <div className="customer-panel-heading">
                            <div>
                                <h2>Appointment Slots</h2>
                                <p>
                                    Create and manage appointment availability.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="warranty-primary-action"
                                onClick={() => {
                                    resetMessages();
                                    setShowSlotForm(true);
                                }}
                            >
                                Create Slot
                            </button>
                        </div>

                        <div className="warranty-table-wrap">
                            <table className="warranty-table appointment-table">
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
                                            <td data-label="Service">
                                                <strong>{slot.serviceType?.name || "—"}</strong>
                                            </td>

                                            <td data-label="Start">
                                                {formatDateTime(slot.startAt)}
                                            </td>

                                            <td data-label="End">
                                                {formatDateTime(slot.endAt)}
                                            </td>

                                            <td data-label="Technician">
                                                {slot.assignedPersonnel?.fullName ||
                                                    "Assigned technician"}
                                            </td>

                                            <td data-label="Capacity">
                                                {slot.bookedCount} / {slot.capacity}
                                            </td>

                                            <td data-label="Status">
                                                <span
                                                    className={`warranty-status ${
                                                        slot.status === "OPEN"
                                                            ? "warranty-status-resolved"
                                                            : "warranty-status-closed"
                                                    }`}
                                                >
                                                    {slot.status}
                                                </span>
                                            </td>

                                            <td data-label="Action">
                                                <button
                                                    type="button"
                                                    className="appointment-text-btn"
                                                    onClick={() => handleSlotStatus(slot)}
                                                    disabled={submitting}
                                                >
                                                    {slot.status === "OPEN"
                                                        ? "Close"
                                                        : "Reopen"}
                                                </button>
                                            </td>
                                        </tr>
                                    ))}

                                    {!slots.length && (
                                        <tr>
                                            <td
                                                colSpan="7"
                                                className="appointment-table-empty"
                                            >
                                                No slots found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {/* APPOINTMENT RECORDS */}
                <section className="customer-panel appointments-panel">
                    <div className="customer-panel-heading appointment-records-heading">
                        <div>
                            <h2>
                                {isCustomer
                                    ? "My Booking History"
                                    : isTechnician
                                        ? "My Appointments"
                                        : "Appointments"}
                            </h2>

                            <p>
                                {isCustomer
                                    ? "Review your upcoming and previous appointments."
                                    : "Review bookings and update attendance when appropriate."}
                            </p>
                        </div>

                        <span className="warranty-total-count">
                            {totalAppointments} appointment(s)
                        </span>
                    </div>

                    <div className="warranty-claims-toolbar appointment-records-toolbar">
                        <label className="warranty-field appointment-status-filter">
                            <span>Status</span>
                            <select
                                value={statusFilter}
                                onChange={(event) =>
                                    setStatusFilter(event.target.value)
                                }
                            >
                                <option value="">All statuses</option>
                                <option value="BOOKED">Booked</option>
                                <option value="CANCELLED">Cancelled</option>
                                <option value="ATTENDED">Attended</option>
                                <option value="NO_SHOW">Missed</option>
                            </select>
                        </label>

                        <button
                            type="button"
                            className="warranty-secondary-button manager-refresh-button"
                            onClick={refreshPage}
                            disabled={loading}
                        >
                            Refresh
                        </button>
                    </div>

                    {loading ? (
                        <div className="warranty-loading">
                            <span className="warranty-loader" />
                            Loading appointments...
                        </div>
                    ) : (
                        <div className="warranty-table-wrap">
                            <table className="warranty-table appointment-table">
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
                                        const canAct =
                                            appointment.status === "BOOKED";

                                        return (
                                            <tr key={appointment._id}>
                                                <td data-label="Appointment">
                                                    <strong className="appointment-number">
                                                        {appointment.appointmentNumber}
                                                    </strong>
                                                    <small>
                                                        {appointment.deviceDescription}
                                                    </small>
                                                </td>

                                                {!isCustomer && (
                                                    <td data-label="Customer">
                                                        <strong className="appointment-customer-name">
                                                            {appointment.customer?.fullName || "—"}
                                                        </strong>
                                                        <small className="appointment-customer-email">
                                                            {appointment.customer?.email || ""}
                                                        </small>
                                                    </td>
                                                )}

                                                <td data-label="Service">
                                                    {appointment.serviceType?.name || "—"}
                                                </td>

                                                <td data-label="Schedule">
                                                    {formatDateTime(
                                                        appointment.slot?.startAt
                                                    )}
                                                </td>

                                                <td data-label="Technician">
                                                    {appointment.assignedPersonnel?.fullName || "—"}
                                                </td>

                                                <td data-label="Status">
                                                    <span
                                                        className={`warranty-status ${
                                                            appointment.status === "BOOKED"
                                                                ? "warranty-status-submitted"
                                                                : appointment.status === "ATTENDED"
                                                                    ? "warranty-status-resolved"
                                                                    : "warranty-status-closed"
                                                        }`}
                                                    >
                                                        {statusLabel[appointment.status] ||
                                                            appointment.status}
                                                    </span>
                                                </td>

                                                <td data-label="Actions">
                                                    <div className="appointment-action-group">
                                                        {canAct && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="appointment-text-btn"
                                                                    onClick={() =>
                                                                        openReschedule(appointment)
                                                                    }
                                                                >
                                                                    Reschedule
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    className="appointment-text-btn danger"
                                                                    onClick={() => {
                                                                        resetMessages();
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
                                                                            resetMessages();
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
                                            <td
                                                colSpan={isCustomer ? "6" : "7"}
                                                className="appointment-table-empty"
                                            >
                                                No appointments found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>

            
            {/* CUSTOMER BOOKING MODAL */}
            {isCustomer && showBookingForm && (
                <div
                    className="appointment-modal-backdrop"
                    onMouseDown={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !submitting
                        ) {
                            setShowBookingForm(false);
                        }
                    }}
                >
                    <form
                        className="appointment-modal"
                        onSubmit={handleBook}
                    >
                        <div className="appointment-modal-header">
                            <div>
                                <span className="appointment-eyebrow">
                                    REPAIRLOOP SERVICES
                                </span>
                                <h2>Book an Appointment</h2>
                            </div>

                            <button
                                type="button"
                                className="appointment-modal-close"
                                aria-label="Close"
                                onClick={() => setShowBookingForm(false)}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="appointment-modal-body">
                            <div className="appointment-field">
                                <label>Service type</label>
                                <select
                                    value={serviceFilter}
                                    onChange={(event) => {
                                        setServiceFilter(event.target.value);
                                        setSelectedSlot("");
                                    }}
                                >
                                    <option value="">
                                        All available services
                                    </option>

                                    {services
                                        .filter((service) => service.isActive)
                                        .map((service) => (
                                            <option
                                                key={service._id}
                                                value={service._id}
                                            >
                                                {service.name} (
                                                {service.durationMinutes} min)
                                            </option>
                                        ))}
                                </select>
                            </div>

                            <div className="appointment-field">
                                <label>Available appointment slot</label>
                                <select
                                    value={selectedSlot}
                                    onChange={(event) =>
                                        setSelectedSlot(event.target.value)
                                    }
                                    required
                                >
                                    <option value="">Choose a slot</option>

                                    {availableBookingSlots.map((slot) => (
                                        <option
                                            key={slot._id}
                                            value={slot._id}
                                        >
                                            {slot.serviceType?.name || "Service"} —{" "}
                                            {formatDateTime(slot.startAt)} —{" "}
                                            {slot.capacity - slot.bookedCount} spot(s) left
                                        </option>
                                    ))}
                                </select>

                                {!availableBookingSlots.length && (
                                    <small>
                                        No available slots found for the selected service.
                                    </small>
                                )}
                            </div>

                            <div className="appointment-field">
                                <label>Describe your device problem</label>
                                <textarea
                                    value={description}
                                    onChange={(event) =>
                                        setDescription(event.target.value)
                                    }
                                    minLength={5}
                                    maxLength={1000}
                                    rows={4}
                                    placeholder="Describe the device and the issue you want inspected..."
                                    required
                                />
                            </div>
                        </div>

                        <div className="appointment-modal-actions">
                            <button
                                type="button"
                                className="appointment-secondary-btn"
                                onClick={() => setShowBookingForm(false)}
                                disabled={submitting}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="appointment-primary-btn"
                                disabled={submitting || !selectedSlot}
                            >
                                {submitting ? "Booking..." : "Confirm Appointment"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* CREATE SERVICE MODAL */}
            {isManagement && showServiceForm && (
                <div
                    className="appointment-modal-backdrop"
                    onMouseDown={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !submitting
                        ) {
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
                                <span className="appointment-eyebrow">
                                    SERVICE CONFIGURATION
                                </span>
                                <h2>Create Appointment Service</h2>
                            </div>

                            <button
                                type="button"
                                className="appointment-modal-close"
                                aria-label="Close"
                                onClick={() => setShowServiceForm(false)}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="appointment-modal-body">
                            <div className="appointment-field">
                                <label>Service name</label>
                                <input
                                    value={serviceForm.name}
                                    onChange={(event) =>
                                        setServiceForm({
                                            ...serviceForm,
                                            name: event.target.value,
                                        })
                                    }
                                    minLength={2}
                                    maxLength={100}
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>Service code</label>
                                <input
                                    value={serviceForm.code}
                                    onChange={(event) =>
                                        setServiceForm({
                                            ...serviceForm,
                                            code: event.target.value.toUpperCase(),
                                        })
                                    }
                                    minLength={2}
                                    maxLength={30}
                                    pattern="[A-Za-z0-9_-]+"
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>Duration (minutes)</label>
                                <input
                                    type="number"
                                    min="5"
                                    max="480"
                                    value={serviceForm.durationMinutes}
                                    onChange={(event) =>
                                        setServiceForm({
                                            ...serviceForm,
                                            durationMinutes: event.target.value,
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>Description</label>
                                <textarea
                                    rows={3}
                                    maxLength={1000}
                                    value={serviceForm.description}
                                    onChange={(event) =>
                                        setServiceForm({
                                            ...serviceForm,
                                            description: event.target.value,
                                        })
                                    }
                                />
                            </div>
                        </div>

                        <div className="appointment-modal-actions">
                            <button
                                type="button"
                                className="appointment-secondary-btn"
                                onClick={() => setShowServiceForm(false)}
                                disabled={submitting}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="appointment-primary-btn"
                                disabled={submitting}
                            >
                                {submitting ? "Creating..." : "Create Service"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* CREATE SLOT MODAL */}
            {isStaff && showSlotForm && (
                <div
                    className="appointment-modal-backdrop"
                    onMouseDown={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !submitting
                        ) {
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
                                <span className="appointment-eyebrow">
                                    SCHEDULE CONFIGURATION
                                </span>
                                <h2>Create Appointment Slot</h2>
                            </div>

                            <button
                                type="button"
                                className="appointment-modal-close"
                                aria-label="Close"
                                onClick={() => setShowSlotForm(false)}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="appointment-modal-body">
                            <div className="appointment-field">
                                <label>Service type</label>
                                <select
                                    value={slotForm.serviceType}
                                    onChange={(event) =>
                                        setSlotForm({
                                            ...slotForm,
                                            serviceType: event.target.value,
                                        })
                                    }
                                    required
                                >
                                    <option value="">Choose service</option>

                                    {services
                                        .filter((service) => service.isActive)
                                        .map((service) => (
                                            <option
                                                key={service._id}
                                                value={service._id}
                                            >
                                                {service.name}
                                            </option>
                                        ))}
                                </select>
                            </div>

                            {isManagement && (
                                <div className="appointment-field">
                                    <label>Assigned Technician</label>

                                    <select
                                        value={slotForm.assignedPersonnel}
                                        onChange={(event) =>
                                            setSlotForm({
                                                ...slotForm,
                                                assignedPersonnel: event.target.value,
                                            })
                                        }
                                        required
                                        disabled={
                                            techniciansLoading ||
                                            technicians.length === 0 ||
                                            Boolean(techniciansError)
                                        }
                                    >
                                        <option value="">
                                            {techniciansLoading
                                                ? "Loading technicians..."
                                                : technicians.length === 0
                                                    ? "No active technicians available"
                                                    : "Select a technician"}
                                        </option>

                                        {technicians.map((technician) => (
                                            <option
                                                key={technician._id}
                                                value={technician._id}
                                            >
                                                {technician.fullName}
                                            </option>
                                        ))}
                                    </select>

                                    {techniciansError && (
                                        <small className="form-error">
                                            {techniciansError}
                                        </small>
                                    )}

                                    {!techniciansLoading &&
                                        !techniciansError &&
                                        technicians.length === 0 && (
                                            <small>
                                                No active Technician accounts are available.
                                            </small>
                                        )}
                                </div>
                            )}

                            <div className="appointment-field">
                                <label>Start date and time</label>
                                <input
                                    type="datetime-local"
                                    value={slotForm.startAt}
                                    onChange={(event) =>
                                        setSlotForm({
                                            ...slotForm,
                                            startAt: event.target.value,
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>End date and time</label>
                                <input
                                    type="datetime-local"
                                    value={slotForm.endAt}
                                    onChange={(event) =>
                                        setSlotForm({
                                            ...slotForm,
                                            endAt: event.target.value,
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="appointment-field">
                                <label>Slot capacity</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="1000"
                                    value={slotForm.capacity}
                                    onChange={(event) =>
                                        setSlotForm({
                                            ...slotForm,
                                            capacity: event.target.value,
                                        })
                                    }
                                    required
                                />
                            </div>
                        </div>

                        <div className="appointment-modal-actions">
                            <button
                                type="button"
                                className="appointment-secondary-btn"
                                onClick={() => setShowSlotForm(false)}
                                disabled={submitting}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="appointment-primary-btn"
                                disabled={submitting}
                            >
                                {submitting ? "Saving..." : "Create Slot"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* CANCEL APPOINTMENT MODAL */}
            {cancelTarget && (
                <div className="appointment-modal-backdrop">
                    <form
                        className="appointment-modal appointment-confirm-modal"
                        onSubmit={handleCancel}
                    >
                        <div className="appointment-modal-header">
                            <div>
                                <span className="appointment-eyebrow">
                                    APPOINTMENT ACTION
                                </span>
                                <h2>Cancel Appointment</h2>
                            </div>

                            <button
                                type="button"
                                className="appointment-modal-close"
                                aria-label="Close"
                                onClick={() => setCancelTarget(null)}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="appointment-modal-body">
                            <p>
                                Cancel {cancelTarget.appointmentNumber}?
                            </p>

                            <div className="appointment-field">
                                <label>Reason (optional)</label>
                                <textarea
                                    rows={3}
                                    maxLength={500}
                                    value={actionNote}
                                    onChange={(event) =>
                                        setActionNote(event.target.value)
                                    }
                                />
                            </div>
                        </div>

                        <div className="appointment-modal-actions">
                            <button
                                type="button"
                                className="appointment-secondary-btn"
                                onClick={() => setCancelTarget(null)}
                                disabled={submitting}
                            >
                                Keep Appointment
                            </button>

                            <button
                                type="submit"
                                className="appointment-danger-btn"
                                disabled={submitting}
                            >
                                {submitting ? "Cancelling..." : "Confirm Cancellation"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* RESCHEDULE APPOINTMENT MODAL */}
            {rescheduleTarget && (
                <div className="appointment-modal-backdrop">
                    <form
                        className="appointment-modal appointment-confirm-modal"
                        onSubmit={handleReschedule}
                    >
                        <div className="appointment-modal-header">
                            <div>
                                <span className="appointment-eyebrow">
                                    APPOINTMENT ACTION
                                </span>
                                <h2>Reschedule Appointment</h2>
                            </div>

                            <button
                                type="button"
                                className="appointment-modal-close"
                                aria-label="Close"
                                onClick={() => setRescheduleTarget(null)}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="appointment-modal-body">
                            <p>
                                Choose another available slot for{" "}
                                {rescheduleTarget.appointmentNumber}.
                            </p>

                            <div className="appointment-field">
                                <label>Replacement slot</label>
                                <select
                                    value={replacementSlot}
                                    onChange={(event) =>
                                        setReplacementSlot(event.target.value)
                                    }
                                    required
                                >
                                    <option value="">
                                        Choose a replacement
                                    </option>

                                    {filteredSlots.map((slot) => (
                                        <option
                                            key={slot._id}
                                            value={slot._id}
                                        >
                                            {formatDateTime(slot.startAt)} ·{" "}
                                            {slot.capacity - slot.bookedCount} spot(s) left
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="appointment-field">
                                <label>Note (optional)</label>
                                <textarea
                                    rows={3}
                                    maxLength={500}
                                    value={actionNote}
                                    onChange={(event) =>
                                        setActionNote(event.target.value)
                                    }
                                />
                            </div>
                        </div>

                        <div className="appointment-modal-actions">
                            <button
                                type="button"
                                className="appointment-secondary-btn"
                                onClick={() => setRescheduleTarget(null)}
                                disabled={submitting}
                            >
                                Back
                            </button>

                            <button
                                type="submit"
                                className="appointment-primary-btn"
                                disabled={submitting || !replacementSlot}
                            >
                                {submitting
                                    ? "Rescheduling..."
                                    : "Confirm Reschedule"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* RECORD ATTENDANCE MODAL */}
            {attendanceTarget && (
                <div className="appointment-modal-backdrop">
                    <form
                        className="appointment-modal appointment-confirm-modal"
                        onSubmit={handleAttendance}
                    >
                        <div className="appointment-modal-header">
                            <div>
                                <span className="appointment-eyebrow">
                                    APPOINTMENT ACTION
                                </span>
                                <h2>Record Attendance</h2>
                            </div>

                            <button
                                type="button"
                                className="appointment-modal-close"
                                aria-label="Close"
                                onClick={() => setAttendanceTarget(null)}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="appointment-modal-body">
                            <p>{attendanceTarget.appointmentNumber}</p>

                            <div className="appointment-field">
                                <label>Attendance result</label>
                                <select
                                    value={attendanceOutcome}
                                    onChange={(event) =>
                                        setAttendanceOutcome(event.target.value)
                                    }
                                >
                                    <option value="ATTENDED">Attended</option>
                                    <option value="NO_SHOW">
                                        Missed appointment
                                    </option>
                                </select>
                            </div>

                            <div className="appointment-field">
                                <label>Note (optional)</label>
                                <textarea
                                    rows={3}
                                    maxLength={500}
                                    value={actionNote}
                                    onChange={(event) =>
                                        setActionNote(event.target.value)
                                    }
                                />
                            </div>
                        </div>

                        <div className="appointment-modal-actions">
                            <button
                                type="button"
                                className="appointment-secondary-btn"
                                onClick={() => setAttendanceTarget(null)}
                                disabled={submitting}
                            >
                                Back
                            </button>

                            <button
                                type="submit"
                                className="appointment-primary-btn"
                                disabled={submitting}
                            >
                                {submitting ? "Saving..." : "Save Attendance"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </main>
    );
};

export default AppointmentPage;