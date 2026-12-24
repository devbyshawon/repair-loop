const path = require("path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.resolve(__dirname, "../.env"),
});

const User = require("../src/models/User");

// F13
const AppointmentServiceType = require("../src/models/AppointmentServiceType");
const AppointmentSlot = require("../src/models/AppointmentSlot");
const Appointment = require("../src/models/Appointment");
const appointmentService = require("../src/services/appointmentService");

// F14
const ServiceComplaint = require("../src/models/ServiceComplaint");
const complaintService = require("../src/services/complaintService");

// F15
const TransportTask = require("../src/models/TransportTask");
const LoanAgreement = require("../src/models/LoanAgreement");
const transportService = require("../src/services/transportService");

// F16
const WarrantyClaim = require("../src/models/WarrantyClaim");
const warrantyService = require("../src/services/warrantyService");

const DATABASE_NAME = "repairloop_demo";

const DEMO_EMAILS = {
    customer: "customer@repairloop.demo",
    manager: "manager@repairloop.demo",
    technician: "technician@repairloop.demo",
    delivery: "delivery@repairloop.demo",
    admin: "admin@repairloop.demo",
};

const now = new Date();

const daysFromNow = (days) =>
    new Date(now.getTime() + days * 86400000);

function section(title) {
    console.log(`\n========== ${title} ==========`);
}

function logSkip(feature, reason) {
    console.log(`${feature}: SKIPPED — ${reason}`);
}

async function loadUsers() {
    const users = {};

    for (const [key, email] of Object.entries(DEMO_EMAILS)) {
        const user = await User.findOne({ email });

        if (!user || !user.isActive) {
            throw new Error(`Missing or inactive demo user: ${email}`);
        }

        users[key] = user;
    }

    if (users.customer.role !== "Customer") {
        throw new Error("Customer demo account has an incorrect role.");
    }

    if (users.manager.role !== "Manager") {
        throw new Error("Manager demo account has an incorrect role.");
    }

    if (users.technician.role !== "Technician") {
        throw new Error("Technician demo account has an incorrect role.");
    }

    if (users.delivery.role !== "Delivery Staff") {
        throw new Error("Delivery demo account has an incorrect role.");
    }

    return users;
}

// ------------------------------------------------------------
// F13 — APPOINTMENTS
// ------------------------------------------------------------

async function seedF13(users) {
    section("F13 — APPOINTMENT BOOKING");

    const serviceDefinitions = [
        {
            name: "Device Diagnostic",
            code: "DEMO-DIAGNOSTIC",
            description: "Initial device inspection and diagnostic appointment.",
            durationMinutes: 30,
            isActive: true,
        },
        {
            name: "Repair Consultation",
            code: "DEMO-CONSULT",
            description: "Customer consultation about repair options.",
            durationMinutes: 45,
            isActive: true,
        },
    ];

    const serviceTypes = [];

    for (const definition of serviceDefinitions) {
        let serviceType = await AppointmentServiceType.findOne({
            code: definition.code,
        });

        if (!serviceType) {
            serviceType = await appointmentService.createServiceType(
                definition,
                users.manager
            );
        }

        serviceTypes.push(serviceType);
        console.log(`Service type: ${serviceType.name}`);
    }

    const appointments = [];

    for (let index = 0; index < serviceTypes.length; index++) {
        const serviceType = serviceTypes[index];

        const startAt = daysFromNow(index + 2);
        startAt.setHours(10 + index * 2, 0, 0, 0);

        const endAt = new Date(
            startAt.getTime() +
            serviceType.durationMinutes * 60000
        );

        let slot = await AppointmentSlot.findOne({
            serviceType: serviceType._id,
            assignedPersonnel: users.technician._id,
            startAt,
        });

        if (!slot) {
            slot = await appointmentService.createSlot(
                {
                    serviceType: serviceType._id,
                    assignedPersonnel: users.technician._id,
                    startAt,
                    endAt,
                    capacity: 3,
                },
                users.manager
            );
        }

        let appointment = await Appointment.findOne({
            customer: users.customer._id,
            slot: slot._id,
            deviceDescription: index === 0
                ? "Samsung Galaxy S23 — diagnostic appointment"
                : "iPhone 13 — repair consultation",
        });

        if (!appointment) {
            appointment = await appointmentService.bookAppointment(
                {
                    slotId: String(slot._id),
                    deviceDescription: index === 0
                        ? "Samsung Galaxy S23 — diagnostic appointment"
                        : "iPhone 13 — repair consultation",
                },
                users.customer
            );
        }

        appointments.push(appointment);

        console.log(
            `${appointment.appointmentNumber}: ${appointment.status}`
        );
    }

    console.log(
        `F13 verification: ${appointments.length} demo appointments available.`
    );
}

// ------------------------------------------------------------
// F14 — COMPLAINTS AND DISPUTES
// ------------------------------------------------------------

async function seedF14(users) {
    section("F14 — COMPLAINTS AND DISPUTES");

    const repairCases = await mongoose.connection
        .collection("repaircases")
        .find(
            { customerUser: users.customer._id },
            {
                projection: {
                    _id: 1,
                    caseNumber: 1,
                    status: 1,
                },
            }
        )
        .sort({ createdAt: 1 })
        .toArray();

    if (!repairCases.length) {
        logSkip("F14", "No repair cases belong to the demo Customer.");
        return;
    }

    const definitions = [
        {
            category: "Service Delay",
            subject: "Demo complaint about repair progress",
            description:
                "I would like an update about the expected repair progress and completion schedule.",
        },
        {
            category: "Agreed Work",
            subject: "Demo complaint about agreed repair work",
            description:
                "Please review the repair work recorded against this case and confirm the agreed scope.",
        },
        {
            category: "Other",
            subject: "Demo request for service clarification",
            description:
                "I would like clarification about the service process and the next steps for this repair.",
        },
    ];

    let created = 0;

    for (let index = 0; index < definitions.length; index++) {
        const repairCase = repairCases[index % repairCases.length];
        const definition = definitions[index];

        let complaint = await ServiceComplaint.findOne({
            customer: users.customer._id,
            repairCase: repairCase._id,
            subject: definition.subject,
        });

        if (!complaint) {
            complaint = await complaintService.createComplaint(
                {
                    repairCase: String(repairCase._id),
                    category: definition.category,
                    subject: definition.subject,
                    description: definition.description,
                },
                users.customer
            );

            created++;
        }

        console.log(
            `${complaint.complaintNumber}: ${complaint.status}`
        );
    }

    console.log(
        `F14 verification: ${created} new complaints created; existing demo complaints preserved.`
    );
}

// ------------------------------------------------------------
// F15 — TRANSPORT AND DELIVERY
// ------------------------------------------------------------

async function seedF15(users) {
    section("F15 — TRANSPORT AND DELIVERY");

    const agreements = await LoanAgreement.find({
        customer: users.customer._id,
        closedAt: null,
    }).sort({ createdAt: 1 });

    if (!agreements.length) {
        logSkip(
            "F15",
            "No active loan agreements are available for a transport task."
        );
        return;
    }

    let created = 0;
    let assigned = 0;

    for (const agreement of agreements) {
        const existing = await TransportTask.findOne({
            customer: users.customer._id,
            type: "LoanCollection",
            sourceId: agreement._id,
            active: true,
        });

        if (existing) {
            console.log(
                `Existing ${existing.type}: ${existing.status}, assigned=${Boolean(existing.assignedTo)}`
            );
            continue;
        }

        try {
            const task = await transportService.createTask(
                users.customer._id,
                {
                    type: "LoanCollection",
                    sourceId: String(agreement._id),
                    contact: {
                        name: users.customer.fullName || "Demo Customer",
                        phone: "+8801700000000",
                    },
                    location: {
                        latitude: 23.7806,
                        longitude: 90.4070,
                        address: "Demo collection address, Dhaka, Bangladesh",
                        confirmed: true,
                    },
                }
            );

            created++;

            console.log(
                `Created ${task.type} task: ${task._id} (${task.status})`
            );

            const currentTask = await TransportTask.findById(task._id);

            const assignedTask = await transportService.assignTask(
                users.manager._id,
                currentTask._id,
                {
                    expectedVersion: currentTask.__v,
                    deliveryStaffId: String(users.delivery._id),
                }
            );

            assigned++;

            console.log(
                `Assigned to Delivery Staff: ${assignedTask._id}`
            );

            // Do not complete a LoanCollection task automatically.
            // Completion triggers the real F4 loan-return workflow.
        } catch (error) {
            console.log(
                `Loan agreement ${agreement._id} not eligible: ${error.message}`
            );
        }
    }

    console.log(
        `F15 verification: ${created} tasks created; ${assigned} assigned.`
    );
}

// ------------------------------------------------------------
// F16 — WARRANTY CLAIMS
// ------------------------------------------------------------

async function seedF16(users) {
    section("F16 — WARRANTY CLAIMS");

    const existingClaims = await WarrantyClaim.find({
        customer: users.customer._id,
    }).select("claimNumber status originalCase");

    if (existingClaims.length) {
        console.log(
            `Existing warranty claims: ${existingClaims.length}`
        );

        for (const claim of existingClaims) {
            console.log(
                `${claim.claimNumber}: ${claim.status}`
            );
        }
    }

    // A valid warranty claim requires:
    // 1. A completed, quality-checked repair.
    // 2. A completed F15 RepairReturn task.
    // 3. Matching delivery and quotation snapshots.
    // 4. Evidence files submitted through the warranty workflow.
    //
    // Never manufacture those records in the seeder.

    const deliveredRepairs = await mongoose.connection
        .collection("repaircases")
        .find(
            {
                customerUser: users.customer._id,
                status: "Ready for return",
                "execution.outcome": "Repaired",
                "execution.progress": 100,
                "transport.deliveredOutcome": "Repaired",
                "transport.returnDeliveredAt": { $exists: true },
                "transport.returnTask": { $exists: true },
            },
            {
                projection: {
                    _id: 1,
                    caseNumber: 1,
                    transport: 1,
                },
            }
        )
        .toArray();

    let eligible = 0;

    for (const repair of deliveredRepairs) {
        const task = await TransportTask.findOne({
            _id: repair.transport.returnTask,
            type: "RepairReturn",
            sourceFamily: "Repair",
            status: "Completed",
            customer: users.customer._id,
            sourceId: repair._id,
        });

        if (task) {
            eligible++;
            console.log(
                `Warranty source eligible for review: ${repair.caseNumber}`
            );
        }
    }

    if (!eligible) {
        logSkip(
            "F16",
            "No completed, matching F15 RepairReturn delivery exists. The existing F7 partial-payment scenario has been preserved."
        );
        return;
    }

    logSkip(
        "F16",
        `${eligible} delivered repair source(s) found. Claim creation needs valid evidence files; no artificial evidence will be generated.`
    );
}

// ------------------------------------------------------------
// MAIN
// ------------------------------------------------------------

async function main() {
    if (process.env.ALLOW_DEMO_SEED !== "true") {
        throw new Error(
            "Seeding blocked. Set ALLOW_DEMO_SEED=true."
        );
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing.");
    }

    await mongoose.connect(process.env.MONGO_URI, {
        dbName: DATABASE_NAME,
    });

    if (mongoose.connection.name !== DATABASE_NAME) {
        throw new Error(
            `Wrong database: ${mongoose.connection.name}`
        );
    }

    console.log(
        `Connected to isolated database: ${mongoose.connection.name}`
    );

    try {
        const users = await loadUsers();

        await seedF13(users);
        await seedF14(users);
        await seedF15(users);
        await seedF16(users);

        section("F13-F16 SUMMARY");
        console.log("F13: Appointment booking seed completed.");
        console.log("F14: Complaint seed completed.");
        console.log("F15: Eligible transport tasks processed.");
        console.log("F16: Warranty eligibility checked.");
        console.log("F13-F16 batch finished.");
    } finally {
        await mongoose.disconnect();
    }
}

main().catch(async (error) => {
    console.error("\nF13-F16 seeding failed:");
    console.error(error);
    await mongoose.disconnect();
    process.exitCode = 1;
});
