const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

require("dotenv").config({
    path: path.resolve(__dirname, "../.env"),
});

// Models
const User = require("../src/models/User");
const RepairCase = require("../src/models/RepairCase");

const Part = require("../src/models/Part");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const PurchaseReceipt = require("../src/models/PurchaseReceipt");
const PurchaseCancellation = require("../src/models/PurchaseCancellation");
const StockAdjustment = require("../src/models/StockAdjustment");
const StockMovement = require("../src/models/StockMovement");

const LoanDevice = require("../src/models/LoanDevice");
const LoanRequest = require("../src/models/LoanRequest");
const LoanAgreement = require("../src/models/LoanAgreement");

const CostComparison = require("../src/models/CostComparison");

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const DEMO_PASSWORD = "Demo@12345";

const SEED_PREFIX = "REPAIRLOOP_DEMO";

const now = new Date();

const daysAgo = (days) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

const daysFromNow = (days) =>
    new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

const makeId = (name) =>
    new mongoose.Types.ObjectId(
        crypto
            .createHash("sha256")
            .update(`${SEED_PREFIX}:${name}`)
            .digest("hex")
            .slice(0, 24)
    );

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

async function ensureById(Model, id, data) {
    let document = await Model.findById(id);

    if (document) {
        return document;
    }

    return Model.create({
        ...data,
        _id: id,
    });
}

async function ensureByField(Model, filter, data) {
    let document = await Model.findOne(filter);

    if (document) {
        return document;
    }

    return Model.create(data);
}

function logSection(title) {
    console.log("\n----------------------------------------");
    console.log(title);
    console.log("----------------------------------------");
}

// --------------------------------------------------
// USERS
// --------------------------------------------------

async function seedUsers() {
    logSection("SEEDING DEMO USERS");

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

    const definitions = [
        {
            key: "customer1",
            fullName: "Demo Customer One",
            email: "demo.customer@repairloop.local",
            phone: "01710000001",
            role: "Customer",
        },
        {
            key: "customer2",
            fullName: "Demo Customer Two",
            email: "demo.customer2@repairloop.local",
            phone: "01710000002",
            role: "Customer",
        },
        {
            key: "manager",
            fullName: "Demo Manager",
            email: "demo.manager@repairloop.local",
            phone: "01710000003",
            role: "Manager",
        },
        {
            key: "technician",
            fullName: "Demo Technician",
            email: "demo.technician@repairloop.local",
            phone: "01710000004",
            role: "Technician",
        },
        {
            key: "inventory",
            fullName: "Demo Inventory Officer",
            email: "demo.inventory@repairloop.local",
            phone: "01710000005",
            role: "Inventory Officer",
        },
        {
            key: "delivery",
            fullName: "Demo Delivery Staff",
            email: "demo.delivery@repairloop.local",
            phone: "01710000006",
            role: "Delivery Staff",
        },
        {
            key: "admin",
            fullName: "Demo Admin",
            email: "demo.admin@repairloop.local",
            phone: "01710000007",
            role: "Admin",
        },
    ];

    const users = {};

    for (const definition of definitions) {
        const user = await ensureByField(
            User,
            { email: definition.email },
            {
                fullName: definition.fullName,
                email: definition.email,
                phone: definition.phone,
                password: passwordHash,
                role: definition.role,
                isActive: true,
                isEmailVerified: true,
                acceptedTerms: true,
                authProvider: "local",
            }
        );

        users[definition.key] = user;

        console.log(
            `${definition.role}: ${definition.email} (${user._id})`
        );
    }

    return users;
}

// --------------------------------------------------
// F1 - REPAIR INTAKE / REPAIR CASES
// --------------------------------------------------

async function seedRepairCases(users) {
    logSection("SEEDING F1 - REPAIR CASES");

    const customer1 = users.customer1;
    const customer2 = users.customer2;
    const technician = users.technician;
    const manager = users.manager;

    const cases = [
        {
            caseNumber: "RL-DEMO-2026-001",
            customerUser: customer1._id,
            customer: {
                name: customer1.fullName,
                email: customer1.email,
                phone: customer1.phone,
            },
            device: {
                category: "Smartphone",
                brand: "Samsung",
                model: "Galaxy S23",
                serialNumber: "DEMO-S23-001",
                accessories: ["Charger", "Phone case"],
                reportedFaults: "Battery drains quickly and device overheats.",
            },
            intake: {
                method: "Walk-in",
                receivedAt: daysAgo(12),
            },
            status: "Submitted",
        },
        {
            caseNumber: "RL-DEMO-2026-002",
            customerUser: customer1._id,
            customer: {
                name: customer1.fullName,
                email: customer1.email,
                phone: customer1.phone,
            },
            device: {
                category: "Laptop",
                brand: "Dell",
                model: "Inspiron 15",
                serialNumber: "DEMO-DELL-002",
                accessories: ["Laptop charger"],
                reportedFaults: "Laptop does not charge consistently.",
            },
            intake: {
                method: "Pickup",
                receivedAt: daysAgo(10),
            },
            status: "Awaiting Customer Approval",
            assignedTechnician: technician._id,
            diagnosis: {
                findings: "Battery health is degraded and charging port needs inspection.",
                faultyComponents: "Battery, Charging port",
                recommendedWork: "Replace battery and inspect charging port.",
                estimatedParts: 6500,
                estimatedLabour: 1000,
                assessedAt: daysAgo(8),
            },
        },
        {
            caseNumber: "RL-DEMO-2026-003",
            customerUser: customer2._id,
            customer: {
                name: customer2.fullName,
                email: customer2.email,
                phone: customer2.phone,
            },
            device: {
                category: "Smartphone",
                brand: "Apple",
                model: "iPhone 13",
                serialNumber: "DEMO-IP13-003",
                accessories: ["Phone case"],
                reportedFaults: "Screen is cracked and touch response is inconsistent.",
            },
            intake: {
                method: "Walk-in",
                receivedAt: daysAgo(9),
            },
            status: "In Progress",
            assignedTechnician: technician._id,
            diagnosis: {
                findings: "Display assembly requires replacement.",
                faultyComponents: "Display assembly",
                recommendedWork: "Replace display assembly and test touch response.",
                estimatedParts: 12000,
                estimatedLabour: 1500,
                assessedAt: daysAgo(7),
            },
        },
        {
            caseNumber: "RL-DEMO-2026-004",
            customerUser: customer2._id,
            customer: {
                name: customer2.fullName,
                email: customer2.email,
                phone: customer2.phone,
            },
            device: {
                category: "Laptop",
                brand: "HP",
                model: "Pavilion 15",
                serialNumber: "DEMO-HP-004",
                accessories: ["Charger"],
                reportedFaults: "Laptop fan makes unusual noise.",
            },
            intake: {
                method: "Pickup",
                receivedAt: daysAgo(6),
            },
            status: "Completed",
            assignedTechnician: technician._id,
            diagnosis: {
                findings: "Cooling fan is worn and requires replacement.",
                faultyComponents: "Cooling fan",
                recommendedWork: "Replace cooling fan and clean internal components.",
                estimatedParts: 2800,
                estimatedLabour: 800,
                assessedAt: daysAgo(5),
            },
        },
        {
            caseNumber: "RL-DEMO-2026-005",
            customerUser: customer1._id,
            customer: {
                name: customer1.fullName,
                email: customer1.email,
                phone: customer1.phone,
            },
            device: {
                category: "Tablet",
                brand: "Samsung",
                model: "Galaxy Tab S8",
                serialNumber: "DEMO-TAB-005",
                accessories: ["Tablet cover"],
                reportedFaults: "Charging port is loose.",
            },
            intake: {
                method: "Walk-in",
                receivedAt: daysAgo(4),
            },
            status: "Under Diagnosis",
            assignedTechnician: technician._id,
            diagnosis: {
                findings: "Charging port connection is unstable.",
                faultyComponents: "Charging port",
                recommendedWork: "Inspect and replace charging port if necessary.",
                estimatedParts: 1800,
                estimatedLabour: 700,
                assessedAt: daysAgo(2),
            },
        },
    ];

    const savedCases = {};

    for (const item of cases) {
        const data = {
            ...item,
            aiSuggestions: [],
            quotations: [],
        };

        if (item.caseNumber === "RL-DEMO-2026-002") {
            data.quotations = [
                {
                    version: 1,
                    items: [
                        {
                            description: "Replacement battery",
                            type: "Part",
                            quantity: 1,
                            unitPrice: 6500,
                        },
                        {
                            description: "Repair labour",
                            type: "Labour",
                            quantity: 1,
                            unitPrice: 1000,
                        },
                    ],
                    total: 7500,
                    scope: "Battery replacement and charging inspection.",
                    warrantyTerms: "30-day repair warranty.",
                    validUntil: daysFromNow(20),
                    createdAt: daysAgo(8),
                    status: "Pending",
                    basedOnCaseVersion: 1,
                    basedOnAssessmentAt: daysAgo(8),
                    issuedBy: manager._id,
                },
            ];
        }

        if (item.caseNumber === "RL-DEMO-2026-003") {
            data.quotations = [
                {
                    version: 1,
                    items: [
                        {
                            description: "Display assembly",
                            type: "Part",
                            quantity: 1,
                            unitPrice: 12000,
                        },
                        {
                            description: "Repair labour",
                            type: "Labour",
                            quantity: 1,
                            unitPrice: 1500,
                        },
                    ],
                    total: 13500,
                    scope: "Display replacement and touch response testing.",
                    warrantyTerms: "60-day repair warranty.",
                    validUntil: daysFromNow(18),
                    createdAt: daysAgo(7),
                    status: "Accepted",
                    basedOnCaseVersion: 1,
                    basedOnAssessmentAt: daysAgo(7),
                    issuedBy: manager._id,
                    respondedAt: daysAgo(6),
                    respondedBy: customer2._id,
                    decisionSource: "Customer portal",
                },
            ];
        }

        if (item.caseNumber === "RL-DEMO-2026-004") {
            data.quotations = [
                {
                    version: 1,
                    items: [
                        {
                            description: "Cooling fan",
                            type: "Part",
                            quantity: 1,
                            unitPrice: 2800,
                        },
                        {
                            description: "Cleaning and labour",
                            type: "Labour",
                            quantity: 1,
                            unitPrice: 800,
                        },
                    ],
                    total: 3600,
                    scope: "Cooling fan replacement and internal cleaning.",
                    warrantyTerms: "30-day repair warranty.",
                    validUntil: daysFromNow(15),
                    createdAt: daysAgo(5),
                    status: "Accepted",
                    basedOnCaseVersion: 1,
                    basedOnAssessmentAt: daysAgo(5),
                    issuedBy: manager._id,
                    respondedAt: daysAgo(4),
                    respondedBy: customer2._id,
                    decisionSource: "Customer portal",
                },
            ];
        }

        const saved = await ensureByField(
            RepairCase,
            { caseNumber: item.caseNumber },
            data
        );

        savedCases[item.caseNumber] = saved;

        console.log(`${saved.caseNumber}: ${saved.status}`);
    }

    return savedCases;
}

// --------------------------------------------------
// F2 + F6 - PARTS, PURCHASE ORDERS AND STOCK
// --------------------------------------------------

async function seedInventoryAndPurchases(users) {
    logSection("SEEDING F2 + F6 - INVENTORY AND PURCHASES");

    const inventory = users.inventory;
    const manager = users.manager;

    const part1 = await ensureByField(
        Part,
        { partCode: "DEMO-BAT-001" },
        {
            partCode: "DEMO-BAT-001",
            name: "Samsung Galaxy Battery",
            description: "Compatible replacement battery for demo devices.",
            compatibleModels: ["Samsung Galaxy S23", "Samsung Galaxy S22"],
            unitCost: 6500,
            reorderLevel: 10,
            availableQuantity: 31,
        }
    );

    const part2 = await ensureByField(
        Part,
        { partCode: "DEMO-DSP-002" },
        {
            partCode: "DEMO-DSP-002",
            name: "iPhone Display Assembly",
            description: "Replacement display assembly for demo devices.",
            compatibleModels: ["iPhone 13", "iPhone 13 Pro"],
            unitCost: 12000,
            reorderLevel: 5,
            availableQuantity: 6,
        }
    );

    // Purchase orders

    const approvedOrder = await ensureByField(
        PurchaseOrder,
        { orderNumber: "PO-DEMO-001" },
        {
            orderNumber: "PO-DEMO-001",
            part: part1._id,
            selectedOffer: {
                source: "DEMO",
                reference: "DEMO-OFFER-001",
                supplierName: "Demo Parts Supplier",
                specification: "Compatible Samsung battery",
                offeredQuantity: 20,
                unitCostMinor: 650000,
                deliveryChargeMinor: 50000,
                expectedDeliveryDate: daysFromNow(5),
                warrantyTerms: "Supplier replacement warranty.",
            },
            orderedQuantity: 15,
            acceptedQuantity: 10,
            cancelledQuantity: 2,
            approvalStatus: "APPROVED",
            createdBy: inventory._id,
            reviewedBy: manager._id,
            reviewedAt: daysAgo(9),
            reviewReason: "Approved for repair inventory.",
            emailStatus: "SENT",
            emailAcceptedAt: daysAgo(8),
            operationVersion: 2,
            createdAt: daysAgo(10),
            updatedAt: daysAgo(4),
        }
    );

    const pendingOrder = await ensureByField(
        PurchaseOrder,
        { orderNumber: "PO-DEMO-002" },
        {
            orderNumber: "PO-DEMO-002",
            part: part2._id,
            selectedOffer: {
                source: "DEMO",
                reference: "DEMO-OFFER-002",
                supplierName: "Mobile Components Ltd.",
                specification: "iPhone 13 display assembly",
                offeredQuantity: 10,
                unitCostMinor: 1200000,
                deliveryChargeMinor: 80000,
                expectedDeliveryDate: daysFromNow(10),
                warrantyTerms: "90-day supplier warranty.",
            },
            orderedQuantity: 5,
            acceptedQuantity: 0,
            cancelledQuantity: 0,
            approvalStatus: "PENDING",
            createdBy: inventory._id,
            emailStatus: "NOT_SENT",
            operationVersion: 0,
            createdAt: daysAgo(2),
            updatedAt: daysAgo(2),
        }
    );

    const rejectedOrder = await ensureByField(
        PurchaseOrder,
        { orderNumber: "PO-DEMO-003" },
        {
            orderNumber: "PO-DEMO-003",
            part: part1._id,
            selectedOffer: {
                source: "DEMO",
                reference: "DEMO-OFFER-003",
                supplierName: "Budget Parts Supplier",
                specification: "Alternative compatible battery",
                offeredQuantity: 15,
                unitCostMinor: 580000,
                deliveryChargeMinor: 60000,
                expectedDeliveryDate: daysFromNow(7),
                warrantyTerms: "30-day supplier warranty.",
            },
            orderedQuantity: 8,
            acceptedQuantity: 0,
            cancelledQuantity: 0,
            approvalStatus: "REJECTED",
            createdBy: inventory._id,
            reviewedBy: manager._id,
            reviewedAt: daysAgo(3),
            reviewReason: "Supplier specification did not meet requirements.",
            emailStatus: "NOT_SENT",
            operationVersion: 1,
            createdAt: daysAgo(4),
            updatedAt: daysAgo(3),
        }
    );

    console.log("Purchase orders:", approvedOrder.orderNumber, pendingOrder.orderNumber, rejectedOrder.orderNumber);

    // Stock movements for part 1:
    // Opening 20 + receipt 10 - damage 2 + adjustment 3 = 31

    const opening1Id = makeId("stock-opening-battery");
    const receiptMovementId = makeId("stock-receipt-battery");
    const damageMovementId = makeId("stock-damage-battery");
    const adjustmentMovementId = makeId("stock-adjustment-in-battery");

    await ensureById(StockMovement, opening1Id, {
        part: part1._id,
        type: "OPENING",
        quantity: 20,
        balanceAfter: 20,
        reason: "Demo opening stock.",
        recordedBy: inventory._id,
        operationKey: "demo-opening-battery",
        createdAt: daysAgo(15),
    });

    await ensureById(StockMovement, receiptMovementId, {
        part: part1._id,
        type: "RECEIPT",
        quantity: 10,
        balanceAfter: 30,
        reason: "Demo purchase order receipt.",
        recordedBy: inventory._id,
        reference: approvedOrder._id,
        operationKey: "purchase-receipt:demo-battery-001",
        createdAt: daysAgo(4),
    });

    await ensureById(StockMovement, damageMovementId, {
        part: part1._id,
        type: "DAMAGE",
        quantity: 2,
        balanceAfter: 28,
        reason: "Two units damaged during handling.",
        recordedBy: inventory._id,
        operationKey: "demo-damage-battery",
        createdAt: daysAgo(3),
    });

    await ensureById(StockMovement, adjustmentMovementId, {
        part: part1._id,
        type: "ADJUSTMENT_IN",
        quantity: 3,
        balanceAfter: 31,
        reason: "Approved physical stock reconciliation.",
        recordedBy: inventory._id,
        approvedBy: manager._id,
        reference: makeId("adjustment-battery-approved"),
        operationKey: "adjustment:demo-battery-approved",
        createdAt: daysAgo(2),
    });

    // Stock movements for part 2:
    // Opening 8 - adjustment 2 = 6

    await ensureById(StockMovement, makeId("stock-opening-display"), {
        part: part2._id,
        type: "OPENING",
        quantity: 8,
        balanceAfter: 8,
        reason: "Demo opening stock.",
        recordedBy: inventory._id,
        operationKey: "demo-opening-display",
        createdAt: daysAgo(12),
    });

    await ensureById(StockMovement, makeId("stock-adjustment-out-display"), {
        part: part2._id,
        type: "ADJUSTMENT_OUT",
        quantity: 2,
        balanceAfter: 6,
        reason: "Approved stock correction.",
        recordedBy: inventory._id,
        approvedBy: manager._id,
        reference: makeId("adjustment-display-approved"),
        operationKey: "adjustment:demo-display-approved",
        createdAt: daysAgo(5),
    });

    // Purchase receipt linked to the stock receipt movement

    await ensureById(PurchaseReceipt, makeId("purchase-receipt-battery"), {
        purchaseOrder: approvedOrder._id,
        part: part1._id,
        acceptedQuantity: 10,
        damagedQuantity: 1,
        incorrectQuantity: 0,
        shortageQuantity: 0,
        reason: "Demo delivery received and inspected.",
        receivedAt: daysAgo(4),
        recordedBy: inventory._id,
        stockMovement: receiptMovementId,
        operationKey: "demo-purchase-receipt-battery",
        createdAt: daysAgo(4),
    });

    // Purchase cancellation

    await ensureById(PurchaseCancellation, makeId("purchase-cancel-battery"), {
        purchaseOrder: approvedOrder._id,
        quantity: 2,
        reason: "Supplier confirmed two units unavailable.",
        cancelledBy: inventory._id,
        operationKey: "demo-purchase-cancellation-battery",
        createdAt: daysAgo(3),
    });

    // Stock adjustments

    await ensureById(StockAdjustment, makeId("adjustment-battery-approved"), {
        part: part1._id,
        direction: "IN",
        quantity: 3,
        reason: "Physical stock count found three additional units.",
        requestedBy: inventory._id,
        status: "APPROVED",
        reviewedBy: manager._id,
        reviewedAt: daysAgo(2),
        reviewReason: "Verified against physical stock.",
        movement: adjustmentMovementId,
        createdAt: daysAgo(3),
        updatedAt: daysAgo(2),
    });

    await ensureById(StockAdjustment, makeId("adjustment-display-pending"), {
        part: part2._id,
        direction: "IN",
        quantity: 4,
        reason: "Pending physical stock verification.",
        requestedBy: inventory._id,
        status: "PENDING",
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
    });

    await ensureById(StockAdjustment, makeId("adjustment-display-rejected"), {
        part: part2._id,
        direction: "OUT",
        quantity: 1,
        reason: "Incorrect stock count request.",
        requestedBy: inventory._id,
        status: "REJECTED",
        reviewedBy: manager._id,
        reviewedAt: daysAgo(2),
        reviewReason: "Request did not include sufficient evidence.",
        createdAt: daysAgo(4),
        updatedAt: daysAgo(2),
    });

    console.log("Parts:", part1.partCode, part2.partCode);
    console.log("Part 1 available quantity:", part1.availableQuantity);
    console.log("Part 2 available quantity:", part2.availableQuantity);
}

// --------------------------------------------------
// F4 - LOAN DEVICES
// --------------------------------------------------

async function seedLoans(users) {
    logSection("SEEDING F4 - LOAN DEVICES");

    const customer = users.customer1;
    const customer2 = users.customer2;
    const manager = users.manager;
    const delivery = users.delivery;

    const devices = [
        {
            code: "DEMO-LOAN-001",
            name: "Demo Samsung Smartphone",
            category: "Smartphone",
            brand: "Samsung",
            model: "Galaxy A54",
            condition: "Excellent",
            status: "Reserved",
        },
        {
            code: "DEMO-LOAN-002",
            name: "Demo Dell Laptop",
            category: "Laptop",
            brand: "Dell",
            model: "Latitude 5420",
            condition: "Good",
            status: "Issued",
        },
        {
            code: "DEMO-LOAN-003",
            name: "Demo Apple Tablet",
            category: "Tablet",
            brand: "Apple",
            model: "iPad 9th Generation",
            condition: "Good",
            status: "Issued",
        },
        {
            code: "DEMO-LOAN-004",
            name: "Demo HP Laptop",
            category: "Laptop",
            brand: "HP",
            model: "ProBook 450",
            condition: "Fair",
            status: "AwaitingInspection",
        },
        {
            code: "DEMO-LOAN-005",
            name: "Demo Samsung Tablet",
            category: "Tablet",
            brand: "Samsung",
            model: "Galaxy Tab A8",
            condition: "Excellent",
            status: "Available",
        },
        {
            code: "DEMO-LOAN-006",
            name: "Demo Lenovo Laptop",
            category: "Laptop",
            brand: "Lenovo",
            model: "ThinkPad E14",
            condition: "Good",
            status: "Available",
        },
        {
            code: "DEMO-LOAN-007",
            name: "Demo Google Smartphone",
            category: "Smartphone",
            brand: "Google",
            model: "Pixel 7",
            condition: "Good",
            status: "Available",
        },
    ];

    const savedDevices = {};

    for (const item of devices) {
        const device = await ensureByField(
            LoanDevice,
            { deviceCode: item.code },
            {
                deviceCode: item.code,
                name: item.name,
                category: item.category,
                brand: item.brand,
                model: item.model,
                accessories: ["Charger", "Protective case"],
                condition: item.condition,
                conditionNotes: "Demo device for frontend testing.",
                status: "Available",
                activeLoan: null,
            }
        );

        savedDevices[item.code] = device;
    }

    const requestDefinitions = [
        {
            key: "reserved",
            customer,
            device: savedDevices["DEMO-LOAN-001"],
            status: "Approved",
        },
        {
            key: "issued",
            customer,
            device: savedDevices["DEMO-LOAN-002"],
            status: "Approved",
        },
        {
            key: "returnRequested",
            customer: customer2,
            device: savedDevices["DEMO-LOAN-003"],
            status: "Approved",
        },
        {
            key: "awaitingInspection",
            customer: customer2,
            device: savedDevices["DEMO-LOAN-004"],
            status: "Approved",
        },
        {
            key: "pending",
            customer,
            device: savedDevices["DEMO-LOAN-005"],
            status: "Pending",
        },
        {
            key: "rejected",
            customer: customer2,
            device: savedDevices["DEMO-LOAN-006"],
            status: "Rejected",
        },
        {
            key: "cancelled",
            customer,
            device: savedDevices["DEMO-LOAN-007"],
            status: "Cancelled",
        },
    ];

    const requests = {};

    for (const item of requestDefinitions) {
        const requestId = makeId(`loan-request-${item.key}`);

        const request = await ensureById(LoanRequest, requestId, {
            customer: item.customer._id,
            device: item.device._id,
            contactName: item.customer.fullName,
            contactPhone: item.customer.phone,
            notes: `Demo loan request: ${item.key}`,
            status: item.status,
            ...(item.status !== "Pending"
                ? {
                    reviewedBy: manager._id,
                    reviewedAt: daysAgo(3),
                    decisionReason:
                        item.status === "Rejected"
                            ? "Demo rejection for frontend testing."
                            : "",
                }
                : {}),
            createdAt: daysAgo(5),
            updatedAt: daysAgo(3),
        });

        requests[item.key] = request;
    }

    const agreementDefinitions = [
        {
            key: "reserved",
            request: requests.reserved,
            device: savedDevices["DEMO-LOAN-001"],
            customer,
            status: "Reserved",
        },
        {
            key: "issued",
            request: requests.issued,
            device: savedDevices["DEMO-LOAN-002"],
            customer,
            status: "Issued",
        },
        {
            key: "returnRequested",
            request: requests.returnRequested,
            device: savedDevices["DEMO-LOAN-003"],
            customer: customer2,
            status: "ReturnRequested",
        },
        {
            key: "awaitingInspection",
            request: requests.awaitingInspection,
            device: savedDevices["DEMO-LOAN-004"],
            customer: customer2,
            status: "AwaitingInspection",
        },
    ];

    const agreementIds = {};

    for (const item of agreementDefinitions) {
        const agreementId = makeId(`loan-agreement-${item.key}`);
        agreementIds[item.key] = agreementId;

        const issued = item.status !== "Reserved";

        const agreement = await ensureById(LoanAgreement, agreementId, {
            request: item.request._id,
            customer: item.customer._id,
            device: item.device._id,
            lendingTerms: "Demo lending agreement. Return the device in its received condition.",
            status: item.status,
            approvedBy: manager._id,
            approvedAt: daysAgo(4),
            ...(issued
                ? {
                    issuedBy: manager._id,
                    issuedAt: daysAgo(3),
                    dueDate: daysFromNow(7),
                    handoverCondition: {
                        condition: item.device.condition,
                        notes: "Demo handover condition.",
                        accessories: ["Charger", "Protective case"],
                    },
                }
                : {}),
            ...(item.status === "ReturnRequested"
                ? {
                    returnRequestedAt: daysAgo(1),
                }
                : {}),
            ...(item.status === "AwaitingInspection"
                ? {
                    returnRequestedAt: daysAgo(2),
                    receivedBy: delivery._id,
                    receivedAt: daysAgo(1),
                    returnCondition: {
                        condition: "Good",
                        notes: "Device received for inspection.",
                        accessories: ["Charger", "Protective case"],
                    },
                }
                : {}),
            closedAt: null,
            createdAt: daysAgo(4),
            updatedAt: daysAgo(1),
        });

        await LoanRequest.updateOne(
            { _id: item.request._id },
            { $set: { loanAgreement: agreement._id } }
        );

        await LoanDevice.updateOne(
            { _id: item.device._id },
            {
                $set: {
                    activeLoan: agreement._id,
                    status:
                        item.status === "Reserved"
                            ? "Reserved"
                            : item.status === "AwaitingInspection"
                                ? "AwaitingInspection"
                                : "Issued",
                },
            }
        );
    }

    // Returned agreement: closed, device available.

    const returnedRequest = await ensureById(
        LoanRequest,
        makeId("loan-request-returned"),
        {
            customer: customer._id,
            device: savedDevices["DEMO-LOAN-005"]._id,
            contactName: customer.fullName,
            contactPhone: customer.phone,
            notes: "Demo completed loan request.",
            status: "Approved",
            reviewedBy: manager._id,
            reviewedAt: daysAgo(12),
            decisionReason: "",
            createdAt: daysAgo(14),
            updatedAt: daysAgo(12),
        }
    );

    const returnedAgreement = await ensureById(
        LoanAgreement,
        makeId("loan-agreement-returned"),
        {
            request: returnedRequest._id,
            customer: customer._id,
            device: savedDevices["DEMO-LOAN-005"]._id,
            lendingTerms: "Demo agreement - returned.",
            status: "Returned",
            approvedBy: manager._id,
            approvedAt: daysAgo(12),
            issuedBy: manager._id,
            issuedAt: daysAgo(11),
            dueDate: daysAgo(4),
            handoverCondition: {
                condition: "Excellent",
                notes: "Original handover condition.",
                accessories: ["Charger", "Protective case"],
            },
            returnRequestedAt: daysAgo(5),
            receivedBy: delivery._id,
            receivedAt: daysAgo(4),
            returnCondition: {
                condition: "Excellent",
                notes: "Returned in good condition.",
                accessories: ["Charger", "Protective case"],
            },
            inspectedBy: manager._id,
            inspectedAt: daysAgo(3),
            inspectionHistory: [
                {
                    inspectedBy: manager._id,
                    inspectedAt: daysAgo(3),
                    accepted: true,
                    condition: {
                        condition: "Excellent",
                        notes: "Returned in good condition.",
                        accessories: ["Charger", "Protective case"],
                    },
                    discrepancies: "",
                },
            ],
            closedAt: daysAgo(3),
            createdAt: daysAgo(12),
            updatedAt: daysAgo(3),
        }
    );

    await LoanRequest.updateOne(
        { _id: returnedRequest._id },
        { $set: { loanAgreement: returnedAgreement._id } }
    );

    await LoanDevice.updateOne(
        { _id: savedDevices["DEMO-LOAN-005"]._id },
        { $set: { status: "Available", activeLoan: null } }
    );

    console.log("Loan devices:", devices.length);
    console.log("Loan requests:", requestDefinitions.length + 1);
    console.log("Active loan agreements:", agreementDefinitions.length);
    console.log("Returned loan agreement: 1");
}

// --------------------------------------------------
// F8 - COST COMPARISONS
// --------------------------------------------------

async function seedCostComparisons(users, cases) {
    logSection("SEEDING F8 - COST COMPARISONS");

    const definitions = [
        {
            key: "comparison-001",
            customer: users.customer1,
            repairCase: cases["RL-DEMO-2026-002"],
            scenarioName: "Dell Laptop Repair vs Replacement",
            replacementPrice: 55000,
            budget: 20000,
            preferredOption: "Repair",
        },
        {
            key: "comparison-002",
            customer: users.customer2,
            repairCase: cases["RL-DEMO-2026-003"],
            scenarioName: "iPhone Display Repair Evaluation",
            replacementPrice: 48000,
            budget: 18000,
            preferredOption: "Repair",
        },
        {
            key: "comparison-003",
            customer: users.customer2,
            repairCase: cases["RL-DEMO-2026-004"],
            scenarioName: "HP Laptop Cooling Repair",
            replacementPrice: 42000,
            budget: 5000,
            preferredOption: "Undecided",
        },
    ];

    for (const item of definitions) {
        const latestQuotation =
            item.repairCase.quotations[
                item.repairCase.quotations.length - 1
            ];

        if (!latestQuotation) {
            console.log(
                `Skipping ${item.scenarioName}: no quotation found.`
            );
            continue;
        }

        const quotation = {
            caseNumber: item.repairCase.caseNumber,
            device: {
                category: item.repairCase.device.category,
                brand: item.repairCase.device.brand,
                model: item.repairCase.device.model,
            },
            version: latestQuotation.version,
            total: latestQuotation.total,
            status: latestQuotation.status,
            issuedAt: latestQuotation.createdAt,
            validUntil: latestQuotation.validUntil,
            scope: latestQuotation.scope,
        };

        await ensureById(
            CostComparison,
            makeId(item.key),
            {
                customer: item.customer._id,
                repairCase: item.repairCase._id,
                scenarioName: item.scenarioName,
                quotation,
                replacementPrice: item.replacementPrice,
                budget: item.budget,
                preferredOption: item.preferredOption,
                createdAt: daysAgo(2),
                updatedAt: daysAgo(2),
            }
        );

        console.log(item.scenarioName);
    }
}

// --------------------------------------------------
// MAIN
// --------------------------------------------------

async function main() {
    if (process.env.ALLOW_DEMO_SEED !== "true") {
        throw new Error(
            "Demo seed blocked. Set ALLOW_DEMO_SEED=true to continue."
        );
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing from server/.env");
    }

    await mongoose.connect(process.env.MONGO_URI);

    const databaseName = mongoose.connection.name;

    console.log("\nConnected to database:", databaseName);

    if (!/(test|dev|local)/i.test(databaseName)) {
        throw new Error(
            `Refusing to seed database "${databaseName}". ` +
            "Only development/test/local databases are allowed."
        );
    }

    const users = await seedUsers();

    const cases = await seedRepairCases(users);

    await seedInventoryAndPurchases(users);

    await seedLoans(users);

    await seedCostComparisons(users, cases);

    console.log("\n========================================");
    console.log("REPAIRLOOP DEMO SEED COMPLETED");
    console.log("========================================");

    console.log("\nDemo password for newly created users:");
    console.log(DEMO_PASSWORD);

    console.log("\nDemo accounts:");
    console.log("Customer:          demo.customer@repairloop.local");
    console.log("Customer 2:        demo.customer2@repairloop.local");
    console.log("Manager:           demo.manager@repairloop.local");
    console.log("Technician:        demo.technician@repairloop.local");
    console.log("Inventory Officer: demo.inventory@repairloop.local");
    console.log("Delivery Staff:    demo.delivery@repairloop.local");
    console.log("Admin:             demo.admin@repairloop.local");

    await mongoose.disconnect();
}

main().catch(async (error) => {
    console.error("\nDEMO SEED FAILED:");
    console.error(error);

    try {
        await mongoose.disconnect();
    } catch (_) {
        // Ignore disconnect errors.
    }

    process.exit(1);
});