const service = require("../services/appointmentService");

const handle = (handler, successStatus = 200) => {
    return async (req, res, next) => {
        try {
            const result = await handler(req);

            return res.status(successStatus).json({
                success: true,
                ...(
                    result !== undefined && result !== null
                        ? { data: result }
                        : {}
                ),
            });
        } catch (error) {
            if (error.statusCode) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message,
                });
            }

            next(error);
        }
    };
};

const listServiceTypes = handle(async (req) => {
    const includeInactive =
        ["Manager", "Admin"].includes(req.user.role) &&
        req.query.includeInactive === "true";

    return service.listServiceTypes({ includeInactive });
});

const listTechnicians = handle(async () => {
    return service.listTechnicians();
});

const createServiceType = handle(async (req) => {
    return service.createServiceType(req.body, req.user);
}, 201);

const updateServiceType = handle(async (req) => {
    return service.updateServiceType(
        req.params.id,
        req.body,
        req.user
    );
});

const listSlots = handle(async (req) => {
    return service.listSlots(req.query);
});

const createSlot = handle(async (req) => {
    return service.createSlot(req.body, req.user);
}, 201);

const updateSlot = handle(async (req) => {
    return service.updateSlot(
        req.params.id,
        req.body,
        req.user
    );
});

const listAppointments = handle(async (req) => {
    return service.listAppointments(req.query, req.user);
});

const bookAppointment = handle(async (req) => {
    return service.bookAppointment(req.body, req.user);
}, 201);

const getAppointment = handle(async (req) => {
    return service.getAppointment(req.params.id, req.user);
});

const cancelAppointment = handle(async (req) => {
    return service.cancelAppointment(
        req.params.id,
        req.body,
        req.user
    );
});

const rescheduleAppointment = handle(async (req) => {
    return service.rescheduleAppointment(
        req.params.id,
        req.body,
        req.user
    );
});

const recordAttendance = handle(async (req) => {
    return service.recordAttendance(
        req.params.id,
        req.body,
        req.user
    );
});

module.exports = {
    listServiceTypes,
    listTechnicians,
    createServiceType,
    updateServiceType,
    listSlots,
    createSlot,
    updateSlot,
    listAppointments,
    bookAppointment,
    getAppointment,
    cancelAppointment,
    rescheduleAppointment,
    recordAttendance,
};