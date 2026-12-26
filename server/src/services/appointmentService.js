
const mongoose = require("mongoose");
const { randomBytes } = require("crypto");

const Appointment = require("../models/Appointment");
const AppointmentSlot = require("../models/AppointmentSlot");
const AppointmentServiceType = require("../models/AppointmentServiceType");
const User = require("../models/User");

class AppointmentError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "AppointmentError";
        this.statusCode = statusCode;
    }
}

const fail = (message, statusCode = 400) => {
    throw new AppointmentError(message, statusCode);
};

const STAFF_ROLES = ["Manager", "Admin", "Technician"];
const MANAGEMENT_ROLES = ["Manager", "Admin"];

const validId = (value) =>
    mongoose.Types.ObjectId.isValid(value);

const objectId = (value) =>
    new mongoose.Types.ObjectId(value);

const requireId = (value, label) => {
    if (!value || !validId(value)) {
        fail(`Invalid ${label}.`);
    }
};

const text = (value, label, min, max) => {
    if (typeof value !== "string") {
        fail(`${label} must be text.`);
    }

    const result = value.trim();

    if (result.length < min || result.length > max) {
        fail(
            `${label} must contain between ${min} and ${max} characters.`
        );
    }

    return result;
};

const positiveInteger = (value, label, min, max) => {
    if (
        !Number.isSafeInteger(value) ||
        value < min ||
        value > max
    ) {
        fail(`${label} must be a whole number between ${min} and ${max}.`);
    }

    return value;
};

const parseDate = (value, label) => {
    const date = new Date(value);

    if (!value || Number.isNaN(date.getTime())) {
        fail(`Invalid ${label}.`);
    }

    return date;
};

const optionalNote = (value) => {
    if (value === undefined || value === null) {
        return "";
    }

    return text(value, "Note", 0, 500);
};

const activeUser = async (userId, roles, session) => {
    const query = User.findOne({
        _id: userId,
        isActive: true,
        role: { $in: roles },
    });

    if (session) query.session(session);

    const user = await query;

    if (!user) {
        fail("Assigned personnel is not an active authorised user.", 422);
    }

    return user;
};

const canManageAppointments = (actor) =>
    MANAGEMENT_ROLES.includes(actor.role);

const canViewAppointment = (appointment, actor) => {
    if (canManageAppointments(actor)) return true;

    if (actor.role === "Customer") {
        return appointment.customer.toString() === actor._id.toString();
    }

    if (actor.role === "Technician") {
        return (
            appointment.assignedPersonnel.toString() ===
            actor._id.toString()
        );
    }

    return false;
};

const assertAppointmentAccess = (appointment, actor) => {
    if (!canViewAppointment(appointment, actor)) {
        fail("You do not have permission to access this appointment.", 403);
    }
};

const startTransaction = async (callback) => {
    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            result = await callback(session);
        });

        return result;
    } finally {
        await session.endSession();
    }
};

// -----------------------------------------------------------------------------
// SERVICE TYPES
// -----------------------------------------------------------------------------

const listServiceTypes = async ({ includeInactive = false } = {}) => {
    const filter = includeInactive ? {} : { isActive: true };

    return AppointmentServiceType.find(filter)
        .populate("createdBy", "fullName email role")
        .populate("updatedBy", "fullName email role")
        .sort({ name: 1 })
        .lean();
};

const createServiceType = async (body, actor) => {
    if (!MANAGEMENT_ROLES.includes(actor.role)) {
        fail("Only Manager or Admin can create appointment service types.", 403);
    }

    const name = text(body.name, "Service name", 2, 100);
    const code = text(body.code, "Service code", 2, 30).toUpperCase();
    const description =
        body.description === undefined
            ? ""
            : text(body.description, "Description", 0, 1000);

    if (!/^[A-Z0-9_-]{2,30}$/.test(code)) {
        fail("Service code may contain only uppercase letters, numbers, _ and -.");
    }

    const durationMinutes = positiveInteger(
        body.durationMinutes,
        "Duration",
        5,
        480
    );

    const existing = await AppointmentServiceType.findOne({
        code,
    });

    if (existing) {
        fail("An appointment service with this code already exists.", 409);
    }

    return AppointmentServiceType.create({
        name,
        code,
        description,
        durationMinutes,
        createdBy: actor._id,
    });
};

const updateServiceType = async (serviceId, body, actor) => {
    if (!MANAGEMENT_ROLES.includes(actor.role)) {
        fail("Only Manager or Admin can update appointment service types.", 403);
    }

    requireId(serviceId, "service ID");

    const allowed = [
        "name",
        "code",
        "description",
        "durationMinutes",
        "isActive",
    ];

    for (const key of Object.keys(body)) {
        if (!allowed.includes(key)) {
            fail(`Unsupported service field: ${key}.`);
        }
    }

    const service = await AppointmentServiceType.findById(serviceId);

    if (!service) {
        fail("Appointment service not found.", 404);
    }

    if (body.name !== undefined) {
        service.name = text(body.name, "Service name", 2, 100);
    }

    if (body.code !== undefined) {
        const code = text(body.code, "Service code", 2, 30).toUpperCase();

        if (!/^[A-Z0-9_-]{2,30}$/.test(code)) {
            fail("Invalid service code.");
        }

        const duplicate = await AppointmentServiceType.findOne({
            code,
            _id: { $ne: service._id },
        });

        if (duplicate) {
            fail("This service code is already in use.", 409);
        }

        service.code = code;
    }

    if (body.description !== undefined) {
        service.description = text(
            body.description,
            "Description",
            0,
            1000
        );
    }

    if (body.durationMinutes !== undefined) {
        service.durationMinutes = positiveInteger(
            body.durationMinutes,
            "Duration",
            5,
            480
        );
    }

    if (body.isActive !== undefined) {
        if (typeof body.isActive !== "boolean") {
            fail("isActive must be a boolean.");
        }

        service.isActive = body.isActive;
    }

    service.updatedBy = actor._id;

    await service.save();

    return service;
};

// -----------------------------------------------------------------------------
// SLOT MANAGEMENT
// -----------------------------------------------------------------------------

const createSlot = async (body, actor) => {
    if (!STAFF_ROLES.includes(actor.role)) {
        fail("Only authorised staff can create appointment slots.", 403);
    }

    requireId(body.serviceType, "service type ID");

    const service = await AppointmentServiceType.findOne({
        _id: body.serviceType,
        isActive: true,
    });

    if (!service) {
        fail("Active appointment service type not found.", 404);
    }

    const assignedPersonnelId =
        actor.role === "Technician"
            ? actor._id
            : body.assignedPersonnel;

    requireId(assignedPersonnelId, "assigned personnel ID");

    await activeUser(
        assignedPersonnelId,
        ["Technician"],
        null
    );

    const startAt = parseDate(body.startAt, "slot start time");
    const endAt = parseDate(body.endAt, "slot end time");

    if (startAt <= new Date()) {
        fail("Appointment slots must start in the future.");
    }

    if (endAt <= startAt) {
        fail("Slot end time must be after its start time.");
    }

    const duration = (endAt - startAt) / 60000;

    if (duration < service.durationMinutes) {
        fail(
            `This service requires at least ${service.durationMinutes} minutes.`
        );
    }

    const capacity = positiveInteger(
        body.capacity,
        "Slot capacity",
        1,
        1000
    );

    return AppointmentSlot.create({
        serviceType: service._id,
        assignedPersonnel: assignedPersonnelId,
        startAt,
        endAt,
        capacity,
        createdBy: actor._id,
    });
};

const listSlots = async (query = {}) => {
    const filter = {
        status: "OPEN",
        startAt: { $gt: new Date() },
        $expr: { $lt: ["$bookedCount", "$capacity"] },
    };

    if (query.serviceType) {
        requireId(query.serviceType, "service type ID");
        filter.serviceType = query.serviceType;
    }

    if (query.assignedPersonnel) {
        requireId(query.assignedPersonnel, "personnel ID");
        filter.assignedPersonnel = query.assignedPersonnel;
    }

    if (query.from || query.to) {
        filter.startAt = {};

        if (query.from) {
            filter.startAt.$gte = parseDate(query.from, "from date");
        }

        if (query.to) {
            filter.startAt.$lte = parseDate(query.to, "to date");
        }
    }

    return AppointmentSlot.find(filter)
        .populate("serviceType")
        .populate("assignedPersonnel", "fullName email role")
        .sort({ startAt: 1 })
        .lean();
};

const updateSlot = async (slotId, body, actor) => {
    requireId(slotId, "slot ID");

    if (!STAFF_ROLES.includes(actor.role)) {
        fail("You cannot update appointment slots.", 403);
    }

    const slot = await AppointmentSlot.findById(slotId);

    if (!slot) {
        fail("Appointment slot not found.", 404);
    }

    if (
        actor.role === "Technician" &&
        slot.assignedPersonnel.toString() !== actor._id.toString()
    ) {
        fail("You can only update your own appointment slots.", 403);
    }

    const allowed = ["capacity", "status", "startAt", "endAt"];

    for (const key of Object.keys(body)) {
        if (!allowed.includes(key)) {
            fail(`Unsupported slot field: ${key}.`);
        }
    }

    if (body.capacity !== undefined) {
        const capacity = positiveInteger(
            body.capacity,
            "Slot capacity",
            1,
            1000
        );

        if (capacity < slot.bookedCount) {
            fail("Capacity cannot be lower than the existing bookings.");
        }

        slot.capacity = capacity;
    }

    if (body.status !== undefined) {
        if (!["OPEN", "CLOSED"].includes(body.status)) {
            fail("Slot status must be OPEN or CLOSED.");
        }

        if (body.status === "CLOSED" && slot.bookedCount > 0) {
            fail("A slot with existing bookings cannot be closed.");
        }

        slot.status = body.status;
    }

    if (
        body.startAt !== undefined ||
        body.endAt !== undefined
    ) {
        if (slot.bookedCount > 0) {
            fail("A slot with existing bookings cannot have its schedule changed.");
        }

        const startAt =
            body.startAt === undefined
                ? slot.startAt
                : parseDate(body.startAt, "slot start time");

        const endAt =
            body.endAt === undefined
                ? slot.endAt
                : parseDate(body.endAt, "slot end time");

        if (startAt <= new Date() || endAt <= startAt) {
            fail("Provide a valid future slot period.");
        }

        const service = await AppointmentServiceType.findById(
            slot.serviceType
        );

        if (!service || (endAt - startAt) / 60000 < service.durationMinutes) {
            fail("Slot duration does not satisfy the service requirements.");
        }

        slot.startAt = startAt;
        slot.endAt = endAt;
    }

    slot.updatedBy = actor._id;

    await slot.save();

    return slot;
};

// -----------------------------------------------------------------------------
// CAPACITY CONTROL
// -----------------------------------------------------------------------------

const reserveSlot = async (slotId, session) => {
    const now = new Date();

    const slot = await AppointmentSlot.findOneAndUpdate(
        {
            _id: slotId,
            status: "OPEN",
            startAt: { $gt: now },
            $expr: { $lt: ["$bookedCount", "$capacity"] },
        },
        {
            $inc: { bookedCount: 1 },
        },
        {
            returnDocument: "after",
            session,
        }
    );

    if (!slot) {
        fail(
            "This appointment slot is no longer available or has reached capacity.",
            409
        );
    }

    return slot;
};

const releaseSlot = async (slotId, session) => {
    const result = await AppointmentSlot.updateOne(
        {
            _id: slotId,
            bookedCount: { $gt: 0 },
        },
        {
            $inc: { bookedCount: -1 },
        },
        { session }
    );

    if (result.modifiedCount !== 1) {
        fail("Unable to release the original appointment slot.", 409);
    }
};

// -----------------------------------------------------------------------------
// BOOKING
// -----------------------------------------------------------------------------

const bookAppointment = async (body, actor) => {
    if (actor.role !== "Customer") {
        fail("Only customers can create appointments.", 403);
    }

    requireId(body.slotId, "slot ID");

    const deviceDescription = text(
        body.deviceDescription,
        "Device problem description",
        5,
        1000
    );

    return startTransaction(async (session) => {
        const slot = await reserveSlot(body.slotId, session);

        const service = await AppointmentServiceType.findOne({
            _id: slot.serviceType,
            isActive: true,
        }).session(session);

        if (!service) {
            fail("This appointment service is no longer available.", 409);
        }

        const appointmentNumber =
            `APT-${Date.now()}-${randomBytes(4).toString("hex").toUpperCase()}`;

        const [appointment] = await Appointment.create(
            [
                {
                    appointmentNumber,
                    customer: actor._id,
                    serviceType: slot.serviceType,
                    slot: slot._id,
                    assignedPersonnel: slot.assignedPersonnel,
                    deviceDescription,
                    status: "BOOKED",
                    bookingHistory: [
                        {
                            action: "BOOKED",
                            newSlot: slot._id,
                            performedBy: actor._id,
                        },
                    ],
                },
            ],
            { session }
        );

        return appointment;
    });
};

// -----------------------------------------------------------------------------
// APPOINTMENT LISTING AND ACCESS
// -----------------------------------------------------------------------------

const listAppointments = async (query, actor) => {
    if (!["Customer", ...STAFF_ROLES].includes(actor.role)) {
        fail("You cannot view appointments.", 403);
    }

    const filter = {};

    if (actor.role === "Customer") {
        filter.customer = actor._id;
    } else if (actor.role === "Technician") {
        filter.assignedPersonnel = actor._id;
    }

    if (query.status) {
        const statuses = ["BOOKED", "CANCELLED", "ATTENDED", "NO_SHOW"];

        if (!statuses.includes(query.status)) {
            fail("Invalid appointment status.");
        }

        filter.status = query.status;
    }

    if (query.customer && MANAGEMENT_ROLES.includes(actor.role)) {
        requireId(query.customer, "customer ID");
        filter.customer = query.customer;
    }

    if (query.assignedPersonnel && MANAGEMENT_ROLES.includes(actor.role)) {
        requireId(query.assignedPersonnel, "personnel ID");
        filter.assignedPersonnel = query.assignedPersonnel;
    }

    const page = Number(query.page || 1);
    const limit = Number(query.limit || 10);

    if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 50
    ) {
        fail("Invalid pagination parameters.");
    }

    const [appointments, total] = await Promise.all([
        Appointment.find(filter)
            .populate("customer", "fullName email phone")
            .populate("serviceType")
            .populate("assignedPersonnel", "fullName email role")
            .populate("slot")
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),

        Appointment.countDocuments(filter),
    ]);

    return {
        appointments,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const getAppointment = async (appointmentId, actor) => {
    requireId(appointmentId, "appointment ID");

    const appointment = await Appointment.findById(appointmentId)
        .populate("customer", "fullName email phone")
        .populate("serviceType")
        .populate("assignedPersonnel", "fullName email role")
        .populate("slot");

    if (!appointment) {
        fail("Appointment not found.", 404);
    }

    assertAppointmentAccess(appointment, actor);

    return appointment;
};

// -----------------------------------------------------------------------------
// CANCELLATION
// -----------------------------------------------------------------------------

const cancelAppointment = async (appointmentId, body, actor) => {
    requireId(appointmentId, "appointment ID");

    const reason =
        body.reason === undefined
            ? ""
            : text(body.reason, "Cancellation reason", 0, 500);

    return startTransaction(async (session) => {
        const appointment = await Appointment.findById(
            appointmentId
        ).session(session);

        if (!appointment) {
            fail("Appointment not found.", 404);
        }

        assertAppointmentAccess(appointment, actor);

        if (appointment.status !== "BOOKED") {
            fail("Only booked appointments can be cancelled.", 409);
        }

        const slot = await AppointmentSlot.findById(
            appointment.slot
        ).session(session);

        if (!slot) {
            fail("Appointment slot not found.", 404);
        }

        if (slot.startAt <= new Date()) {
            fail("An appointment cannot be cancelled after its start time.");
        }

        await releaseSlot(slot._id, session);

        appointment.status = "CANCELLED";
        appointment.cancelledBy = actor._id;
        appointment.cancelledAt = new Date();
        appointment.cancellationReason = reason;

        appointment.bookingHistory.push({
            action: "CANCELLED",
            previousSlot: slot._id,
            performedBy: actor._id,
            note: reason,
        });

        await appointment.save({ session });

        return appointment;
    });
};

// -----------------------------------------------------------------------------
// RESCHEDULING
// -----------------------------------------------------------------------------

const rescheduleAppointment = async (appointmentId, body, actor) => {
    requireId(appointmentId, "appointment ID");
    requireId(body.newSlotId, "replacement slot ID");

    const note =
        body.note === undefined
            ? ""
            : text(body.note, "Rescheduling note", 0, 500);

    return startTransaction(async (session) => {
        const appointment = await Appointment.findById(
            appointmentId
        ).session(session);

        if (!appointment) {
            fail("Appointment not found.", 404);
        }

        assertAppointmentAccess(appointment, actor);

        if (appointment.status !== "BOOKED") {
            fail("Only booked appointments can be rescheduled.", 409);
        }

        const originalSlot = await AppointmentSlot.findById(
            appointment.slot
        ).session(session);

        if (!originalSlot) {
            fail("Original appointment slot not found.", 404);
        }

        if (originalSlot.startAt <= new Date()) {
            fail("An appointment cannot be rescheduled after its start time.");
        }

        if (
            originalSlot._id.toString() === body.newSlotId.toString()
        ) {
            fail("Choose a different appointment slot.");
        }

        // Secure the replacement slot before releasing the old slot.
        const replacementSlot = await reserveSlot(
            body.newSlotId,
            session
        );

        if (
            replacementSlot.serviceType.toString() !==
            appointment.serviceType.toString()
        ) {
            fail("The replacement slot must offer the same service type.");
        }

        await releaseSlot(originalSlot._id, session);

        appointment.bookingHistory.push({
            action: "RESCHEDULED",
            previousSlot: originalSlot._id,
            newSlot: replacementSlot._id,
            performedBy: actor._id,
            note,
        });

        appointment.slot = replacementSlot._id;
        appointment.assignedPersonnel = replacementSlot.assignedPersonnel;

        await appointment.save({ session });

        return appointment;
    });
};

// -----------------------------------------------------------------------------
// ATTENDANCE
// -----------------------------------------------------------------------------

const recordAttendance = async (appointmentId, body, actor) => {
    requireId(appointmentId, "appointment ID");

    if (!STAFF_ROLES.includes(actor.role)) {
        fail("Only authorised staff can record appointment attendance.", 403);
    }

    if (!["ATTENDED", "NO_SHOW"].includes(body.outcome)) {
        fail("Attendance outcome must be ATTENDED or NO_SHOW.");
    }

    const note =
        body.note === undefined
            ? ""
            : text(body.note, "Attendance note", 0, 500);

    const appointment = await Appointment.findById(appointmentId);

    if (!appointment) {
        fail("Appointment not found.", 404);
    }

    if (
        actor.role === "Technician" &&
        appointment.assignedPersonnel.toString() !== actor._id.toString()
    ) {
        fail("You can only record attendance for appointments assigned to you.", 403);
    }

    if (appointment.status !== "BOOKED") {
        fail("Attendance has already been recorded or appointment is cancelled.", 409);
    }

    const slot = await AppointmentSlot.findById(appointment.slot);

    if (!slot) {
        fail("Appointment slot not found.", 404);
    }

    if (slot.startAt > new Date()) {
        fail("Attendance cannot be recorded before the appointment starts.");
    }

    const updated = await Appointment.findOneAndUpdate(
        {
            _id: appointment._id,
            status: "BOOKED",
        },
        {
            $set: {
                status: body.outcome,
                "attendance.recordedBy": actor._id,
                "attendance.recordedAt": new Date(),
                "attendance.outcome": body.outcome,
                "attendance.note": note,
            },
        },
        { returnDocument: "after", runValidators: true }
    );

    if (!updated) {
        fail("Appointment was updated by another user. Refresh and try again.", 409);
    }

    return updated;
};

module.exports = {
    AppointmentError,
    listServiceTypes,
    createServiceType,
    updateServiceType,
    createSlot,
    listSlots,
    updateSlot,
    bookAppointment,
    listAppointments,
    getAppointment,
    cancelAppointment,
    rescheduleAppointment,
    recordAttendance,
};