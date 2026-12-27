const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const controller = require("../controllers/appointmentController");

const router = express.Router();

const appointmentStaff = ["Manager", "Admin", "Technician"];
const appointmentViewers = ["Customer", "Manager", "Admin", "Technician"];
const appointmentManagers = ["Manager", "Admin"];

// All appointment endpoints require authentication.
router.use(authenticateUser);

// Service types
router.get(
    "/services",
    authorizeRoles(...appointmentViewers),
    controller.listServiceTypes
);

router.post(
    "/services",
    authorizeRoles(...appointmentManagers),
    controller.createServiceType
);

router.patch(
    "/services/:id",
    authorizeRoles(...appointmentManagers),
    controller.updateServiceType
);

// Appointment availability and slot management
router.get(
    "/slots",
    authorizeRoles(...appointmentViewers),
    controller.listSlots
);

router.post(
    "/slots",
    authorizeRoles(...appointmentStaff),
    controller.createSlot
);

router.patch(
    "/slots/:id",
    authorizeRoles(...appointmentStaff),
    controller.updateSlot
);

router.get(
    "/technicians",
    authorizeRoles(...appointmentManagers),
    controller.listTechnicians
);

// Appointment booking and listing
router.get(
    "/",
    authorizeRoles(...appointmentViewers),
    controller.listAppointments
);

router.post(
    "/",
    authorizeRoles("Customer"),
    controller.bookAppointment
);

// Appointment actions
router.patch(
    "/:id/cancel",
    authorizeRoles(...appointmentViewers),
    controller.cancelAppointment
);

router.patch(
    "/:id/reschedule",
    authorizeRoles(...appointmentViewers),
    controller.rescheduleAppointment
);

router.patch(
    "/:id/attendance",
    authorizeRoles(...appointmentStaff),
    controller.recordAttendance
);

// Keep the generic ID route after the named routes.
router.get(
    "/:id",
    authorizeRoles(...appointmentViewers),
    controller.getAppointment
);

module.exports = router;