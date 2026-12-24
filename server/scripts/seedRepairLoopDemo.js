const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.resolve(__dirname, "../.env"),
});

const User = require("../src/models/User");
const RepairCase = require("../src/models/RepairCase");
const Part = require("../src/models/Part");
const StockMovement = require("../src/models/StockMovement");
const StockAdjustment = require("../src/models/StockAdjustment");
const SupplierRequirement = require("../src/models/SupplierRequirement");
const SupplierOffer = require("../src/models/SupplierOffer");

const { evaluateSupplierOffer } = require("../src/utils/supplierQuotationUtils");


const DATABASE_NAME = "repairloop_demo";
const SEED_PREFIX = "REPAIRLOOP_DEMO_V2";

const DEMO_ACCOUNTS = [
    { key: "customer", email: "customer@repairloop.demo", role: "Customer" },
    { key: "manager", email: "manager@repairloop.demo", role: "Manager" },
    { key: "technician", email: "technician@repairloop.demo", role: "Technician" },
    { key: "inventory", email: "inventory@repairloop.demo", role: "Inventory Officer" },
    { key: "delivery", email: "delivery@repairloop.demo", role: "Delivery Staff" },
    { key: "admin", email: "admin@repairloop.demo", role: "Admin" },
];

const now = new Date();

const daysAgo = (days) =>
    new Date(now.getTime() - days * 86400000);

const daysFromNow = (days) =>
    new Date(now.getTime() + days * 86400000);

const makeId = (key) =>
    new mongoose.Types.ObjectId(
        crypto
            .createHash("sha256")
            .update(`${SEED_PREFIX}:${key}`)
            .digest("hex")
            .slice(0, 24)
    );

async function ensureById(Model, key, data) {
    const _id = makeId(key);

    return Model.findOneAndUpdate(
        { _id },
        { $setOnInsert: { ...data, _id } },
        {
            returnDocument: "after",
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
            timestamps: false,
        }
    );
}

async function ensureByField(Model, filter, data) {
    return Model.findOneAndUpdate(
        filter,
        { $setOnInsert: data },
        {
            returnDocument: "after",
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
            timestamps: false,
        }
    );
}

function section(title) {
    console.log(`\n========== ${title} ==========`);
}

async function loadDemoUsers() {
    section("VERIFYING SIX DEMO ACCOUNTS");

    const users = {};

    for (const account of DEMO_ACCOUNTS) {
        const user = await User.findOne({
            email: account.email,
        });

        if (!user) {
            throw new Error(
                `Missing demo account: ${account.email}. ` +
                "Run the existing seedDemoAccounts.js first."
            );
        }

        if (user.role !== account.role || !user.isActive) {
            throw new Error(
                `Invalid demo account configuration: ${account.email}`
            );
        }

        users[account.key] = user;

        console.log(
            `Verified ${account.role}: ${account.email}`
        );
    }

    return users;
}

async function verifyDatabase() {
    if (process.env.ALLOW_DEMO_SEED !== "true") {
        throw new Error(
            "Seeding blocked. Set ALLOW_DEMO_SEED=true."
        );
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing from server/.env");
    }

    await mongoose.connect(process.env.MONGO_URI, {
        dbName: DATABASE_NAME,
    });

    if (mongoose.connection.name !== DATABASE_NAME) {
        throw new Error(
            `Wrong database: ${mongoose.connection.name}. ` +
            `Expected ${DATABASE_NAME}.`
        );
    }

    console.log(`Connected to isolated database: ${DATABASE_NAME}`);
}

async function main() {
    await verifyDatabase();

    const users = await loadDemoUsers();

    await seedRepairCases(users);
    await seedInventory(users);
    await seedSupplierQuotations(users);
    await verifyF1ToF3();
    await seedLoans(users);
    await verifyF4();
  await seedF5ToF8(users);
await seedF9ToF12(users);

    section("F1-F3 SEED COMPLETED");
    console.log("Database:", mongoose.connection.name);
    console.log("Demo accounts used:", Object.keys(users).length);

    await mongoose.disconnect();
}

main().catch(async (error) => {
    console.error("\nDEMO SEED FAILED:");
    console.error(error.message);

    try {
        await mongoose.disconnect();
    } catch (_) {
        // Ignore disconnect errors.
    }

    process.exitCode = 1;
});

// ============================================================
// F1 - REPAIR INTAKE, DIAGNOSIS AND QUOTATIONS
// ============================================================

async function seedRepairCases(users) {
    section("F1 - REPAIR CASES");

    const customer = users.customer;
    const technician = users.technician;

    const customerSnapshot = {
        name: customer.fullName || customer.name || "Demo Customer",
        email: customer.email,
        phone: customer.phone || "",
    };

    const definitions = [
        {
            key: "intake-submitted",
            caseNumber: "RL-DEMO-2026-101",
            device: {
                category: "Smartphone",
                brand: "Samsung",
                model: "Galaxy S23",
                serialNumber: "SN-S23-DEMO-101",
                accessories: ["Original charger"],
                reportedFaults: "Battery drains unusually quickly and device heats up.",
                photos: [],
            },
            status: "Submitted",
            method: "Walk-in",
            receivedDaysAgo: 1,
        },
        {
            key: "diagnosis-pending",
            caseNumber: "RL-DEMO-2026-102",
            device: {
                category: "Laptop",
                brand: "Dell",
                model: "Inspiron 15",
                serialNumber: "SN-DELL-DEMO-102",
                accessories: ["Power adapter"],
                reportedFaults: "Laptop randomly shuts down during normal use.",
                photos: [],
            },
            status: "Under Diagnosis",
            method: "Walk-in",
            receivedDaysAgo: 4,
            diagnosis: {
                findings: "Thermal inspection indicates degraded cooling performance.",
                faultyComponents: "Cooling fan and thermal interface",
                recommendedWork: "Replace cooling fan and renew thermal compound.",
                estimatedParts: 4200,
                estimatedLabour: 1200,
                assessedAt: daysAgo(2),
                unrepairable: false,
            },
        },
        {
            key: "quotation-pending",
            caseNumber: "RL-DEMO-2026-103",
            device: {
                category: "Smartphone",
                brand: "Apple",
                model: "iPhone 13",
                serialNumber: "SN-IP13-DEMO-103",
                accessories: ["Protective case"],
                reportedFaults: "Display flickers and touch response is intermittent.",
                photos: [],
            },
            status: "Awaiting Customer Approval",
            method: "Walk-in",
            receivedDaysAgo: 7,
            diagnosis: {
                findings: "Display assembly has intermittent touch-controller failure.",
                faultyComponents: "Display assembly",
                recommendedWork: "Replace display assembly and perform touch calibration.",
                estimatedParts: 11500,
                estimatedLabour: 1500,
                assessedAt: daysAgo(5),
                unrepairable: false,
            },
            quotation: {
                version: 1,
                items: [
                    {
                        description: "iPhone 13 display assembly",
                        type: "Part",
                        quantity: 1,
                        unitPrice: 11500,
                    },
                    {
                        description: "Display replacement and calibration",
                        type: "Labour",
                        quantity: 1,
                        unitPrice: 1500,
                    },
                ],
                total: 13000,
                scope: "Replace the display assembly and test touch response.",
                warrantyTerms: "90-day warranty on the replaced display assembly.",
                warrantyDurationDays: 90,
                status: "Pending",
                createdAt: daysAgo(3),
                validUntil: daysFromNow(10),
                issuedBy: users.manager._id,
                basedOnCaseVersion: 0,
            },
        },
        {
            key: "approved-repair",
            caseNumber: "RL-DEMO-2026-104",
            device: {
                category: "Laptop",
                brand: "HP",
                model: "Pavilion 15",
                serialNumber: "SN-HP-DEMO-104",
                accessories: ["Power adapter", "Laptop sleeve"],
                reportedFaults: "Laptop fan is noisy and cooling is inconsistent.",
                photos: [],
            },
            status: "Approved",
            method: "Walk-in",
            receivedDaysAgo: 10,
            diagnosis: {
                findings: "Cooling fan bearing is worn and thermal compound is degraded.",
                faultyComponents: "Cooling fan",
                recommendedWork: "Replace fan and renew thermal compound.",
                estimatedParts: 2800,
                estimatedLabour: 800,
                assessedAt: daysAgo(8),
                unrepairable: false,
            },
            quotation: {
                version: 1,
                items: [
                    {
                        description: "HP Pavilion compatible cooling fan",
                        type: "Part",
                        quantity: 1,
                        unitPrice: 2800,
                    },
                    {
                        description: "Fan replacement and thermal service",
                        type: "Labour",
                        quantity: 1,
                        unitPrice: 800,
                    },
                ],
                total: 3600,
                scope: "Replace the cooling fan and renew thermal compound.",
                warrantyTerms: "90-day service warranty.",
                warrantyDurationDays: 90,
                status: "Accepted",
                createdAt: daysAgo(7),
                validUntil: daysFromNow(5),
                issuedBy: users.manager._id,
                respondedAt: daysAgo(6),
                respondedBy: customer._id,
                decisionNote: "Customer approved the repair quotation.",
                decisionSource: "Recorded customer confirmation",
                basedOnCaseVersion: 0,
            },
        },
        {
            key: "quotation-rejected",
            caseNumber: "RL-DEMO-2026-105",
            device: {
                category: "Tablet",
                brand: "Samsung",
                model: "Galaxy Tab S8",
                serialNumber: "SN-TABS8-DEMO-105",
                accessories: [],
                reportedFaults: "Charging port is loose and charging disconnects frequently.",
                photos: [],
            },
            status: "Quotation Rejected",
            method: "Walk-in",
            receivedDaysAgo: 14,
            diagnosis: {
                findings: "Charging connector is physically damaged.",
                faultyComponents: "USB-C charging connector",
                recommendedWork: "Replace charging connector assembly.",
                estimatedParts: 2200,
                estimatedLabour: 900,
                assessedAt: daysAgo(12),
                unrepairable: false,
            },
            quotation: {
                version: 1,
                items: [
                    {
                        description: "Galaxy Tab S8 charging connector",
                        type: "Part",
                        quantity: 1,
                        unitPrice: 2200,
                    },
                    {
                        description: "Connector replacement",
                        type: "Labour",
                        quantity: 1,
                        unitPrice: 900,
                    },
                ],
                total: 3100,
                scope: "Replace the damaged charging connector.",
                warrantyTerms: "90-day replacement-part warranty.",
                warrantyDurationDays: 90,
                status: "Rejected",
                createdAt: daysAgo(10),
                validUntil: daysAgo(2),
                issuedBy: users.manager._id,
                respondedAt: daysAgo(8),
                respondedBy: customer._id,
                decisionNote: "Customer declined the quotation.",
                decisionSource: "Recorded customer confirmation",
                basedOnCaseVersion: 0,
            },
        },
    ];

    const saved = {};

    for (const item of definitions) {
        const data = {
            caseNumber: item.caseNumber,
            customerUser: customer._id,
            assignedTechnician: item.diagnosis ? technician._id : null,
            customer: customerSnapshot,
            device: item.device,
            intake: {
                method: item.method,
                receivedAt: daysAgo(item.receivedDaysAgo),
                physicalCondition: "Device received with normal external wear.",
            },
            status: item.status,
            ...(item.diagnosis ? { diagnosis: item.diagnosis } : {}),
            ...(item.quotation
                ? { quotations: [item.quotation] }
                : {}),
            createdAt: daysAgo(item.receivedDaysAgo),
            updatedAt: daysAgo(1),
        };

        const record = await ensureById(
            RepairCase,
            `case:${item.key}`,
            data
        );

        saved[item.key] = record;
        console.log(`${record.caseNumber}: ${record.status}`);
    }

    return saved;
}


// ============================================================
// F2 - PARTS, STOCK MOVEMENTS AND ADJUSTMENTS
// ============================================================

async function seedInventory(users) {
    section("F2 - INVENTORY");

    const definitions = [
        {
            key: "battery-s23",
            partCode: "RL-DEMO-BAT-001",
            name: "Samsung Galaxy S23 Battery",
            description: "Replacement battery compatible with Samsung Galaxy S23 series.",
            compatibleModels: ["Samsung Galaxy S23", "Samsung Galaxy S22"],
            unitCost: 4200,
            reorderLevel: 10,
            finalBalance: 38,
            movements: [
                {
                    key: "battery-opening",
                    type: "OPENING",
                    quantity: 24,
                    balanceAfter: 24,
                    reason: "Initial verified warehouse stock.",
                    days: 30,
                },
                {
                    key: "battery-receipt",
                    type: "RECEIPT",
                    quantity: 12,
                    balanceAfter: 36,
                    reason: "Accepted supplier delivery.",
                    reference: "RL-DEMO-GRN-001",
                    days: 15,
                },
                {
                    key: "battery-damage",
                    type: "DAMAGE",
                    quantity: 1,
                    balanceAfter: 35,
                    reason: "One battery damaged during handling.",
                    days: 8,
                },
                {
                    key: "battery-adjustment-in",
                    type: "ADJUSTMENT_IN",
                    quantity: 3,
                    balanceAfter: 38,
                    reason: "Verified stock count correction.",
                    days: 3,
                },
            ],
        },
        {
            key: "display-iphone13",
            partCode: "RL-DEMO-DSP-002",
            name: "iPhone 13 Display Assembly",
            description: "Replacement OLED display assembly for iPhone 13.",
            compatibleModels: ["iPhone 13"],
            unitCost: 10500,
            reorderLevel: 8,
            finalBalance: 11,
            movements: [
                {
                    key: "display-opening",
                    type: "OPENING",
                    quantity: 8,
                    balanceAfter: 8,
                    reason: "Initial verified warehouse stock.",
                    days: 28,
                },
                {
                    key: "display-receipt",
                    type: "RECEIPT",
                    quantity: 5,
                    balanceAfter: 13,
                    reason: "Accepted supplier delivery.",
                    reference: "RL-DEMO-GRN-002",
                    days: 12,
                },
                {
                    key: "display-adjustment-out",
                    type: "ADJUSTMENT_OUT",
                    quantity: 2,
                    balanceAfter: 11,
                    reason: "Two units removed after a verified stock discrepancy.",
                    days: 4,
                },
            ],
        },
        {
            key: "charging-port",
            partCode: "RL-DEMO-USB-003",
            name: "USB-C Charging Port Assembly",
            description: "Replacement USB-C charging connector assembly.",
            compatibleModels: ["Samsung Galaxy Tab S8", "Samsung Galaxy S23"],
            unitCost: 1800,
            reorderLevel: 5,
            finalBalance: 3,
            movements: [
                {
                    key: "port-opening",
                    type: "OPENING",
                    quantity: 4,
                    balanceAfter: 4,
                    reason: "Initial verified warehouse stock.",
                    days: 20,
                },
                {
                    key: "port-repair-issue",
                    type: "REPAIR_ISSUE",
                    quantity: 1,
                    balanceAfter: 3,
                    reason: "Part issued for a repair job.",
                    reference: "RL-DEMO-2026-105",
                    days: 2,
                },
            ],
        },
    ];

    const parts = {};

    for (const item of definitions) {
        const part = await ensureByField(
            Part,
            { partCode: item.partCode },
            {
                _id: makeId(`part:${item.key}`),
                partCode: item.partCode,
                name: item.name,
                description: item.description,
                compatibleModels: item.compatibleModels,
                unitCost: item.unitCost,
                reorderLevel: item.reorderLevel,
                availableQuantity: item.finalBalance,
            }
        );

        parts[item.key] = part;

        for (const movement of item.movements) {
            const isAdjustment = [
                "ADJUSTMENT_IN",
                "ADJUSTMENT_OUT",
            ].includes(movement.type);

            await ensureByField(
                StockMovement,
                {
                    operationKey: `${SEED_PREFIX}:${movement.key}`,
                },
                {
                    _id: makeId(`movement:${movement.key}`),
                    part: part._id,
                    type: movement.type,
                    quantity: movement.quantity,
                    balanceAfter: movement.balanceAfter,
                    reason: movement.reason,
                    recordedBy: users.inventory._id,
                    ...(isAdjustment
                        ? { approvedBy: users.manager._id }
                        : {}),
                    reference: movement.reference || movement.key,
                    operationKey: `${SEED_PREFIX}:${movement.key}`,
                    createdAt: daysAgo(movement.days),
                }
            );
        }

        const calculatedBalance = item.movements.reduce(
            (balance, movement) => {
                if (["OPENING", "RECEIPT", "ADJUSTMENT_IN"].includes(movement.type)) {
                    return balance + movement.quantity;
                }

                return balance - movement.quantity;
            },
            0
        );

        if (
            calculatedBalance !== item.finalBalance ||
            part.availableQuantity !== item.finalBalance
        ) {
            throw new Error(
                `Stock balance mismatch for ${item.partCode}: ` +
                `calculated=${calculatedBalance}, stored=${part.availableQuantity}`
            );
        }

        console.log(
            `${part.partCode}: ${part.availableQuantity} units ` +
            `(reorder level ${part.reorderLevel})`
        );
    }

    // Approved adjustment linked to its immutable stock movement.
    const batteryMovement = await StockMovement.findOne({
        operationKey: `${SEED_PREFIX}:battery-adjustment-in`,
    });

    await ensureById(
        StockAdjustment,
        "adjustment:battery-approved",
        {
            part: parts["battery-s23"]._id,
            direction: "IN",
            quantity: 3,
            reason: "Physical stock count confirmed three additional units.",
            requestedBy: users.inventory._id,
            status: "APPROVED",
            reviewedBy: users.manager._id,
            reviewedAt: daysAgo(3),
            reviewReason: "Approved after physical stock verification.",
            movement: batteryMovement._id,
        }
    );

    // Pending adjustment intentionally has no stock movement.
    await ensureById(
        StockAdjustment,
        "adjustment:display-pending",
        {
            part: parts["display-iphone13"]._id,
            direction: "IN",
            quantity: 4,
            reason: "Request to correct a possible receiving discrepancy.",
            requestedBy: users.inventory._id,
            status: "PENDING",
            reviewedBy: null,
            reviewedAt: null,
            reviewReason: "",
            movement: null,
        }
    );

    // Rejected adjustment intentionally has no stock movement.
    await ensureById(
        StockAdjustment,
        "adjustment:port-rejected",
        {
            part: parts["charging-port"]._id,
            direction: "OUT",
            quantity: 1,
            reason: "Proposed write-off pending supporting evidence.",
            requestedBy: users.inventory._id,
            status: "REJECTED",
            reviewedBy: users.manager._id,
            reviewedAt: daysAgo(2),
            reviewReason: "Rejected because the physical stock count did not support the request.",
            movement: null,
        }
    );

    console.log("Stock movements and adjustment examples seeded.");

    return parts;
}


// ============================================================
// F3 - SUPPLIER REQUIREMENTS, OFFERS AND SELECTION
// ============================================================

async function seedSupplierQuotations(users) {
    section("F3 - SUPPLIER QUOTATIONS");

    const definitions = [
        {
            key: "battery-selected",
            partName: "Samsung Galaxy S23 Battery",
            deviceModel: "Samsung Galaxy S23",
            requiredSpecification: "Original-equivalent 3900mAh battery with protection circuit.",
            specificationCode: "BAT-S23-3900",
            requiredQuantity: 15,
            status: "selected",
            selectedOfferKey: "battery-selected-best",
            selectionReason: "Best balance of specification compliance, price and delivery.",
            offers: [
                {
                    key: "battery-selected-best",
                    supplierName: "Dhaka Mobile Components",
                    offeredSpecification: "3900mAh protected replacement battery.",
                    specificationCode: "BAT-S23-3900",
                    offeredQuantity: 20,
                    unitPrice: 3950,
                    deliveryCharge: 250,
                    warrantyTerms: "Six-month replacement warranty.",
                    days: 5,
                },
                {
                    key: "battery-selected-alt",
                    supplierName: "Gadget Parts BD",
                    offeredSpecification: "3900mAh compatible replacement battery.",
                    specificationCode: "BAT-S23-3900",
                    offeredQuantity: 15,
                    unitPrice: 4200,
                    deliveryCharge: 150,
                    warrantyTerms: "Three-month replacement warranty.",
                    days: 7,
                },
            ],
        },
        {
            key: "display-open",
            partName: "iPhone 13 Display Assembly",
            deviceModel: "iPhone 13",
            requiredSpecification: "OLED display assembly with touch functionality.",
            specificationCode: "DSP-IP13-OLED",
            requiredQuantity: 8,
            status: "open",
            offers: [
                {
                    key: "display-open-a",
                    supplierName: "Mobile Parts Wholesale",
                    offeredSpecification: "OLED display assembly with touch controller.",
                    specificationCode: "DSP-IP13-OLED",
                    offeredQuantity: 10,
                    unitPrice: 9800,
                    deliveryCharge: 300,
                    warrantyTerms: "Three-month replacement warranty.",
                    days: 6,
                },
                {
                    key: "display-open-b",
                    supplierName: "Premium Device Supplies",
                    offeredSpecification: "OLED display assembly with touch controller.",
                    specificationCode: "DSP-IP13-OLED",
                    offeredQuantity: 8,
                    unitPrice: 10200,
                    deliveryCharge: 200,
                    warrantyTerms: "Six-month replacement warranty.",
                    days: 9,
                },
            ],
        },
    ];

    for (const item of definitions) {
        const requirement = await ensureById(
            SupplierRequirement,
            `requirement:${item.key}`,
            {
                partName: item.partName,
                deviceModel: item.deviceModel,
                requiredSpecification: item.requiredSpecification,
                specificationCode: item.specificationCode,
                requiredQuantity: item.requiredQuantity,
                status: item.status,
                offerRevision: item.offers.length,
                purchaseOrderRevision: 0,
                selectedOfferId: null,
                selectedBy: null,
                selectionReason: null,
                selectedAt: null,
                createdAt: daysAgo(10),
                updatedAt: daysAgo(2),
            }
        );

        const offers = {};

        for (const offer of item.offers) {
            offers[offer.key] = await ensureById(
                SupplierOffer,
                `offer:${offer.key}`,
                {
                    requirementId: requirement._id,
                    supplierName: offer.supplierName,
                    offeredSpecification: offer.offeredSpecification,
                    specificationCode: offer.specificationCode,
                    offeredQuantity: offer.offeredQuantity,
                    unitPrice: offer.unitPrice,
                    deliveryCharge: offer.deliveryCharge,
                    expectedDeliveryDate: daysFromNow(offer.days),
                    warrantyTerms: offer.warrantyTerms,
                    createdAt: daysAgo(offer.days + 2),
                }
            );
        }

        if (item.status === "selected") {
            const selectedOffer = offers[item.selectedOfferKey];

            if (!selectedOffer) {
                throw new Error(
                    `Selected offer missing for requirement ${item.key}`
                );
            }

            const evaluation = evaluateSupplierOffer(
                selectedOffer,
                requirement
            );

            if (!evaluation.isEligible) {
                throw new Error(
                    `Selected supplier offer is ineligible: ${item.key}. ` +
                    JSON.stringify(evaluation.ineligibilityReasons)
                );
            }

            await SupplierRequirement.updateOne(
                { _id: requirement._id },
                {
                    $set: {
                        status: "selected",
                        selectedOfferId: selectedOffer._id,
                        selectedBy: users.manager._id,
                        selectionReason: item.selectionReason,
                        selectedAt: daysAgo(2),
                    },
                }
            );
        }

        console.log(
            `${item.partName}: ${item.status}, ${item.offers.length} offers`
        );
    }
}


// ============================================================
// F1-F3 VERIFICATION
// ============================================================

async function verifyF1ToF3() {
    section("VERIFYING F1-F3");

    const [
        caseCount,
        partCount,
        movementCount,
        adjustmentCount,
        requirementCount,
        offerCount,
        selectedCount,
    ] = await Promise.all([
        RepairCase.countDocuments({
            caseNumber: /^RL-DEMO-2026-10[1-5]$/,
        }),
        Part.countDocuments({
            partCode: /^RL-DEMO-/,
        }),
        StockMovement.countDocuments({
            operationKey: new RegExp(`^${SEED_PREFIX}:`),
        }),
        StockAdjustment.countDocuments({
            _id: {
                $in: [
                    makeId("adjustment:battery-approved"),
                    makeId("adjustment:display-pending"),
                    makeId("adjustment:port-rejected"),
                ],
            },
        }),
        SupplierRequirement.countDocuments({
            _id: {
                $in: [
                    makeId("requirement:battery-selected"),
                    makeId("requirement:display-open"),
                ],
            },
        }),
        SupplierOffer.countDocuments({
            _id: {
                $in: [
                    makeId("offer:battery-selected-best"),
                    makeId("offer:battery-selected-alt"),
                    makeId("offer:display-open-a"),
                    makeId("offer:display-open-b"),
                ],
            },
        }),
        SupplierRequirement.countDocuments({
            _id: makeId("requirement:battery-selected"),
            status: "selected",
            selectedOfferId: { $ne: null },
            selectedBy: { $ne: null },
        }),
    ]);

    console.log({
        repairCases: caseCount,
        parts: partCount,
        stockMovements: movementCount,
        stockAdjustments: adjustmentCount,
        supplierRequirements: requirementCount,
        supplierOffers: offerCount,
        selectedRequirements: selectedCount,
    });

    if (
        caseCount !== 5 ||
        partCount < 3 ||
        movementCount !== 9 ||
        adjustmentCount !== 3 ||
        requirementCount !== 2 ||
        offerCount !== 4 ||
        selectedCount !== 1
    ) {
        throw new Error("F1-F3 verification failed. Review the counts above.");
    }

    console.log("F1-F3 verification passed.");
}

// ============================================================
// F4 - LOAN MANAGEMENT
// ============================================================

async function seedLoans(users) {
    section("F4 - LOAN MANAGEMENT");

    const LoanDevice = require("../src/models/LoanDevice");
    const LoanRequest = require("../src/models/LoanRequest");
    const LoanAgreement = require("../src/models/LoanAgreement");

    const {
        approveLoanRequest,
        rejectLoanRequest,
    } = require("../src/services/loanApprovalService");

    const {
        issueLoanDevice,
    } = require("../src/services/loanLifecycleService");

    const {
        requestLoanReturn,
        receiveLoanReturn,
    } = require("../src/services/loanReturnService");

    const {
        inspectLoanReturn,
    } = require("../src/services/loanInspectionService");

    const devices = [
        {
            key: "loan:pending",
            code: "RL-DEMO-LOAN-001",
            name: "Samsung Galaxy A54 Loan Device",
            category: "Smartphone",
            brand: "Samsung",
            model: "Galaxy A54",
            condition: "Good",
            accessories: ["Charger", "USB-C Cable"],
        },
        {
            key: "loan:rejected",
            code: "RL-DEMO-LOAN-002",
            name: "Dell Latitude Loan Laptop",
            category: "Laptop",
            brand: "Dell",
            model: "Latitude 5420",
            condition: "Good",
            accessories: ["Charger", "Laptop Bag"],
        },
        {
            key: "loan:reserved",
            code: "RL-DEMO-LOAN-003",
            name: "iPhone 12 Loan Device",
            category: "Smartphone",
            brand: "Apple",
            model: "iPhone 12",
            condition: "Excellent",
            accessories: ["Charging Cable"],
        },
        {
            key: "loan:overdue",
            code: "RL-DEMO-LOAN-004",
            name: "HP ProBook Loan Laptop",
            category: "Laptop",
            brand: "HP",
            model: "ProBook 450 G8",
            condition: "Good",
            accessories: ["Charger", "Laptop Bag"],
        },
        {
            key: "loan:inspection",
            code: "RL-DEMO-LOAN-005",
            name: "Samsung Galaxy Tab S7 Loan Tablet",
            category: "Tablet",
            brand: "Samsung",
            model: "Galaxy Tab S7",
            condition: "Good",
            accessories: ["Charger", "S Pen"],
        },
        {
            key: "loan:returned",
            code: "RL-DEMO-LOAN-006",
            name: "Lenovo ThinkPad Loan Laptop",
            category: "Laptop",
            brand: "Lenovo",
            model: "ThinkPad E14",
            condition: "Excellent",
            accessories: ["Charger", "Laptop Bag"],
        },
    ];

    for (const item of devices) {
        await LoanDevice.findOneAndUpdate(
            { _id: makeId(item.key) },
            {
                $setOnInsert: {
                    _id: makeId(item.key),
                    deviceCode: item.code,
                    name: item.name,
                    category: item.category,
                    brand: item.brand,
                    model: item.model,
                    accessories: item.accessories,
                    condition: item.condition,
                    conditionNotes: "Demonstration device maintained by RepairLoop.",
                    status: "Available",
                    activeLoan: null,
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                runValidators: true,
                setDefaultsOnInsert: true,
                timestamps: false,
            }
        );
    }

    const scenarios = [
        {
            key: "loan-request:pending",
            deviceKey: "loan:pending",
            status: "Pending",
            notes: "Temporary replacement requested while the customer's phone is being repaired.",
        },
        {
            key: "loan-request:rejected",
            deviceKey: "loan:rejected",
            status: "Rejected",
            notes: "Customer requested a temporary laptop.",
        },
        {
            key: "loan-request:reserved",
            deviceKey: "loan:reserved",
            status: "Approved",
            notes: "Temporary phone requested during repair.",
        },
        {
            key: "loan-request:overdue",
            deviceKey: "loan:overdue",
            status: "Approved",
            notes: "Temporary laptop requested during motherboard repair.",
        },
        {
            key: "loan-request:inspection",
            deviceKey: "loan:inspection",
            status: "Approved",
            notes: "Tablet loan for a customer awaiting a replacement part.",
        },
        {
            key: "loan-request:returned",
            deviceKey: "loan:returned",
            status: "Approved",
            notes: "Temporary laptop loan; device has been returned.",
        },
    ];

    const deviceByKey = new Map(
        devices.map((item) => [item.key, item])
    );

    for (const item of scenarios) {
        const device = deviceByKey.get(item.deviceKey);

        await LoanRequest.findOneAndUpdate(
            { _id: makeId(item.key) },
            {
                $setOnInsert: {
                    _id: makeId(item.key),
                    customer: users.customer._id,
                    device: makeId(item.deviceKey),
                    contactName: "RepairLoop Demo Customer",
                    contactPhone: "+8801700000000",
                    notes: item.notes,
                    status: "Pending",
                    reviewedBy: null,
                    reviewedAt: null,
                    decisionReason: "",
                    loanAgreement: null,
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                runValidators: true,
                setDefaultsOnInsert: true,
                timestamps: false,
            }
        );

        const requestId = makeId(item.key);
        let request = await LoanRequest.findById(requestId);

        if (item.status === "Rejected" && request.status === "Pending") {
            await rejectLoanRequest({
                requestId,
                actorId: users.manager._id,
                reason: "The requested device is reserved for another scheduled service requirement.",
            });
        }

        if (
            item.status === "Approved" &&
            request.status === "Pending"
        ) {
            await approveLoanRequest({
                requestId,
                actorId: users.manager._id,
                lendingTerms:
                    "Demonstration loan agreement. Customer must return the device with its listed accessories.",
            });
        }

        request = await LoanRequest.findById(requestId);

        if (item.status === "Pending") {
            console.log(`${device.code}: Pending request`);
            continue;
        }

        if (item.status === "Rejected") {
            console.log(`${device.code}: Rejected request`);
            continue;
        }

        let agreement = await LoanAgreement.findOne({
            request: requestId,
        });

        if (!agreement) {
            throw new Error(`Missing loan agreement for ${device.code}`);
        }

        const agreementId = agreement._id;
        const handoverCondition = {
            condition: device.condition,
            notes: "Condition recorded at device handover.",
            accessories: device.accessories,
        };

        // Keep this scenario reserved for the Manager's approval/issuance demo.
        // All other approved scenarios proceed to issuance.
        if (
            agreement.status === "Reserved" &&
            item.key !== "loan-request:reserved"
        ) {
            await issueLoanDevice({
                agreementId,
                actorId: users.manager._id,
                dueDate: daysFromNow(30).toISOString(),
                handoverCondition,
            });

            agreement = await LoanAgreement.findById(agreementId);
        }

        // Overdue scenario: preserve a genuine issued agreement,
        // but move its historical issue and due dates into the past.
        if (item.key === "loan-request:overdue") {
            const issuedAt = daysAgo(20);
            const dueDate = daysAgo(5);
            const approvedAt = daysAgo(21);

            await LoanAgreement.updateOne(
                { _id: agreementId },
                {
                    $set: {
                        approvedAt,
                        issuedAt,
                        dueDate,
                    },
                },
                { timestamps: false }
            );

            await LoanRequest.updateOne(
                { _id: requestId },
                { $set: { reviewedAt: approvedAt } },
                { timestamps: false }
            );
        }

        // Issued -> ReturnRequested -> AwaitingInspection
        if (item.key === "loan-request:inspection") {
            agreement = await LoanAgreement.findById(agreementId);

            if (agreement.status === "Issued") {
                await requestLoanReturn({
                    agreementId,
                    customerId: users.customer._id,
                });
            }

            agreement = await LoanAgreement.findById(agreementId);

            if (agreement.status === "ReturnRequested") {
                await receiveLoanReturn({
                    agreementId,
                    actorId: users.manager._id,
                });
            }
        }

        // Issued -> AwaitingInspection -> Returned
        if (item.key === "loan-request:returned") {
            agreement = await LoanAgreement.findById(agreementId);

            if (agreement.status === "Issued") {
                await receiveLoanReturn({
                    agreementId,
                    actorId: users.manager._id,
                });
            }

            agreement = await LoanAgreement.findById(agreementId);

            if (agreement.status === "AwaitingInspection") {
                await inspectLoanReturn({
                    agreementId,
                    actorId: users.manager._id,
                    accepted: true,
                    returnCondition: handoverCondition,
                    discrepancies: "",
                });
            }
        }

        agreement = await LoanAgreement.findById(agreementId);

        console.log(
            `${device.code}: ${agreement.status}`
        );
    }
}


// ============================================================
// F4 VERIFICATION
// ============================================================

async function verifyF4() {
    section("VERIFYING F4 - LOAN MANAGEMENT");

    const LoanDevice = require("../src/models/LoanDevice");
    const LoanRequest = require("../src/models/LoanRequest");
    const LoanAgreement = require("../src/models/LoanAgreement");

    const ids = [
        "loan:pending",
        "loan:rejected",
        "loan:reserved",
        "loan:overdue",
        "loan:inspection",
        "loan:returned",
    ];

    const deviceIds = ids.map((key) => makeId(key));
    const requestIds = [
        "loan-request:pending",
        "loan-request:rejected",
        "loan-request:reserved",
        "loan-request:overdue",
        "loan-request:inspection",
        "loan-request:returned",
    ].map((key) => makeId(key));

    const [
        devices,
        requests,
        agreements,
        overdueCount,
    ] = await Promise.all([
        LoanDevice.find({ _id: { $in: deviceIds } }).lean(),
        LoanRequest.find({ _id: { $in: requestIds } }).lean(),
        LoanAgreement.find({ request: { $in: requestIds } }).lean(),
        LoanAgreement.countDocuments({
            request: makeId("loan-request:overdue"),
            status: { $in: ["Issued", "ReturnRequested"] },
            dueDate: { $lt: new Date() },
            receivedAt: null,
            closedAt: null,
        }),
    ]);

    const statuses = {
        devices: devices.length,
        requests: requests.length,
        agreements: agreements.length,
        pendingRequests: requests.filter((item) => item.status === "Pending").length,
        rejectedRequests: requests.filter((item) => item.status === "Rejected").length,
        approvedRequests: requests.filter((item) => item.status === "Approved").length,
        reservedAgreements: agreements.filter((item) => item.status === "Reserved").length,
        issuedAgreements: agreements.filter((item) => item.status === "Issued").length,
        awaitingInspection: agreements.filter((item) => item.status === "AwaitingInspection").length,
        returnedAgreements: agreements.filter((item) => item.status === "Returned").length,
        overdueAgreements: overdueCount,
    };

    console.log(statuses);

    if (
        devices.length !== 6 ||
        requests.length !== 6 ||
        agreements.length !== 4 ||
        statuses.pendingRequests !== 1 ||
        statuses.rejectedRequests !== 1 ||
        statuses.approvedRequests !== 4 ||
        statuses.reservedAgreements !== 1 ||
        statuses.issuedAgreements !== 1 ||
        statuses.awaitingInspection !== 1 ||
        statuses.returnedAgreements !== 1 ||
        overdueCount !== 1
    ) {
        throw new Error("F4 verification failed. Review the loan records.");
    }

    console.log("F4 verification passed.");
}

// ============================================================
// F5-F8 - EXECUTION, PURCHASING, INVOICING, COST COMPARISON
// ============================================================

async function seedF5ToF8(users) {
    const mongoose = require("mongoose");

    const RepairCase = require("../src/models/RepairCase");
    const Part = require("../src/models/Part");
    const Invoice = require("../src/models/Invoice");
    const Payment = require("../src/models/Payment");
    const CostComparison = require("../src/models/CostComparison");

    const CaseRecord = require("../src/modules/execution/CaseRecord");
    const workflow = require("../src/modules/execution/workflow");

    const {
        createPurchaseOrder,
        reviewPurchaseOrder,
    } = require("../src/services/purchaseOrderService");

    const {
        saveComparison,
    } = require("../src/services/costComparisonService");

    const {
        calculateInvoiceAmounts,
        bdtToPaisa,
    } = require("../src/utils/invoiceUtils");

    // Enable only the application's development demo-offer mechanism.
    // No supplier email or external payment provider is invoked here.
    process.env.ENABLE_PURCHASE_DEMO_OFFERS = "true";

    section("F5-F8 - CONNECTED DEMO DATA");

    // --------------------------------------------------------
    // F6 - DEMO PARTS AND PURCHASE ORDERS
    // --------------------------------------------------------

    console.log("\n========== F6 - PURCHASE ORDERS ==========");

    const demoParts = [
        {
            partCode: "TEST-ONEPLUS-NORD-SCREEN",
            name: "OnePlus Nord Replacement Screen",
            partName: "OnePlus Nord Replacement Screen",
            compatibleModels: ["OnePlus Nord"],
            unitCost: 2700,
            reorderLevel: 5,
            availableQuantity: 2,
        },
        {
            partCode: "TEST-A14-SCREEN",
            name: "Samsung Galaxy A14 Replacement Screen",
            partName: "Samsung Galaxy A14 Replacement Screen",
            compatibleModels: ["Samsung Galaxy A14"],
            unitCost: 2500,
            reorderLevel: 5,
            availableQuantity: 3,
        },
    ];

    for (const part of demoParts) {
        await Part.findOneAndUpdate(
            { partCode: part.partCode },
            { $setOnInsert: part },
            {
                upsert: true,
                returnDocument: "after",
                runValidators: true,
                setDefaultsOnInsert: true,
                timestamps: false,
            }
        );
    }

    const purchaseScenarios = [
        {
            reference: "DEMO-F6-ONEPLUS-001",
            quantity: 2,
            status: "PENDING",
        },
        {
            reference: "DEMO-F6-ONEPLUS-001",
            quantity: 3,
            status: "APPROVED",
        },
        {
            reference: "DEMO-F6-A14-001",
            quantity: 2,
            status: "REJECTED",
        },
    ];

    const purchaseModels = require("../src/models/PurchaseOrder");

    for (const scenario of purchaseScenarios) {
        let order = await purchaseModels.findOne({
            createdBy: users.inventory._id,
            "selectedOffer.reference": scenario.reference,
            orderedQuantity: scenario.quantity,
        }).sort({ createdAt: 1 });

        if (!order) {
            order = await createPurchaseOrder({
                offerReference: scenario.reference,
                orderedQuantity: scenario.quantity,
                createdBy: users.inventory._id,
            });
        }

        if (
            scenario.status !== "PENDING" &&
            order.approvalStatus === "PENDING"
        ) {
            order = await reviewPurchaseOrder({
                orderId: order._id,
                reviewerId: users.manager._id,
                decision: scenario.status,
                reviewReason:
                    scenario.status === "APPROVED"
                        ? "Approved for the demonstration inventory replenishment."
                        : "Rejected because the proposed purchase does not meet the current procurement requirement.",
            });
        }

        console.log(
            `${order.orderNumber}: ${order.approvalStatus} (${scenario.reference})`
        );
    }

    // --------------------------------------------------------
    // F7 - INVOICE AND MANUAL PAYMENT
    // --------------------------------------------------------

    console.log("\n========== F7 - INVOICING AND PAYMENTS ==========");

    const repairCase = await RepairCase.findOne({
        caseNumber: "RL-DEMO-2026-104",
    });

    if (!repairCase) {
        throw new Error("F7/F8/F5 source repair case RL-DEMO-2026-104 was not found.");
    }

    const acceptedQuotation = (repairCase.quotations || [])
        .filter((quotation) => quotation.status === "Accepted")
        .sort((a, b) => b.version - a.version)[0];

    if (!acceptedQuotation || !acceptedQuotation.items?.length) {
        throw new Error("The source repair case has no accepted quotation with invoice items.");
    }

    let invoice = await Invoice.findOne({
        repairCase: repairCase._id,
        quotationVersion: acceptedQuotation.version,
    });

    if (!invoice) {
        if (repairCase.status !== "Approved") {
            throw new Error(
                "Cannot create the demo invoice: source repair case must still be Approved."
            );
        }

        const items = acceptedQuotation.items.map((item) => {
            if (
                !["Part", "Labour"].includes(item.type) ||
                !Number.isSafeInteger(item.quantity) ||
                item.quantity < 1 ||
                !item.description?.trim()
            ) {
                throw new Error("The accepted quotation contains invalid invoice items.");
            }

            const unitPricePaisa = bdtToPaisa(item.unitPrice);
            const lineTotalPaisa = unitPricePaisa * item.quantity;

            if (!Number.isSafeInteger(lineTotalPaisa)) {
                throw new Error("An invoice line exceeds the safe amount limit.");
            }

            return {
                description: item.description.trim(),
                itemType: item.type,
                quantity: item.quantity,
                unitPricePaisa,
                lineTotalPaisa,
            };
        });

        const quoteTotal = bdtToPaisa(acceptedQuotation.total);
        const itemsTotal = items.reduce(
            (sum, item) => sum + item.lineTotalPaisa,
            0
        );

        if (itemsTotal !== quoteTotal) {
            throw new Error("Invoice items do not match the accepted quotation total.");
        }

        const amounts = calculateInvoiceAmounts({
            items,
            adjustments: [],
        });

        invoice = await Invoice.create({
            invoiceNumber: "RL-DEMO-INV-2026-104",
            repairCase: repairCase._id,
            customer: repairCase.customerUser,
            quotationVersion: acceptedQuotation.version,
            items,
            ...amounts,
            adjustments: [],
            paidAmountPaisa: 0,
            outstandingAmountPaisa: amounts.totalAmountPaisa,
            status: "Issued",
            createdBy: users.manager._id,
        });
    }

    const paymentTransactionId = `RL-MAN-DEMO-${String(invoice._id)}`;

    const existingPayment = await Payment.findOne({
        transactionId: paymentTransactionId,
    });

    if (!existingPayment && invoice.outstandingAmountPaisa > 1) {
        const paymentAmountPaisa = Math.min(
            120000,
            Math.floor(invoice.outstandingAmountPaisa / 2)
        );

        if (
            paymentAmountPaisa <= 0 ||
            paymentAmountPaisa >= invoice.outstandingAmountPaisa
        ) {
            throw new Error("Could not calculate a valid partial demo payment.");
        }

        const session = await mongoose.startSession();

        try {
            await session.withTransaction(async () => {
                const currentInvoice = await Invoice.findById(invoice._id)
                    .session(session);

                const duplicate = await Payment.findOne({
                    transactionId: paymentTransactionId,
                }).session(session);

                if (duplicate) return;

                if (currentInvoice.outstandingAmountPaisa <= paymentAmountPaisa) {
                    throw new Error("The demo payment would clear the entire invoice.");
                }

                await Payment.create(
                    [{
                        invoice: currentInvoice._id,
                        customer: currentInvoice.customer,
                        amountPaisa: paymentAmountPaisa,
                        paymentMethod: "Bank Transfer",
                        paymentType: "Partial",
                        transactionId: paymentTransactionId,
                        status: "Success",
                        currency: "BDT",
                        verifiedAt: new Date(),
                        paidAt: new Date(),
                        gatewayResponse: {
                            source: "Manual",
                            demo: true,
                            recordedBy: String(users.manager._id),
                        },
                    }],
                    { session }
                );

                currentInvoice.paidAmountPaisa += paymentAmountPaisa;
                currentInvoice.outstandingAmountPaisa =
                    currentInvoice.totalAmountPaisa -
                    currentInvoice.paidAmountPaisa;
                currentInvoice.status = "Partially Paid";

                await currentInvoice.save({ session });
            });
        } finally {
            await session.endSession();
        }
    }

    invoice = await Invoice.findById(invoice._id);

    console.log({
        invoiceNumber: invoice.invoiceNumber,
        totalBDT: invoice.totalAmountPaisa / 100,
        paidBDT: invoice.paidAmountPaisa / 100,
        outstandingBDT: invoice.outstandingAmountPaisa / 100,
        status: invoice.status,
    });

    // --------------------------------------------------------
    // F8 - COST COMPARISON SCENARIOS
    // --------------------------------------------------------

    console.log("\n========== F8 - COST COMPARISON ==========");

    const comparisonScenarios = [
        {
            scenarioName: "Repair vs Premium Replacement",
            replacementPrice: 45000,
            budget: 50000,
            preferredOption: "Repair",
        },
        {
            scenarioName: "Repair vs Budget Replacement",
            replacementPrice: 2500,
            budget: 3000,
            preferredOption: "Replacement",
        },
        {
            scenarioName: "Repair Decision Pending",
            replacementPrice: 12000,
            budget: 10000,
            preferredOption: "Undecided",
        },
    ];

    for (const scenario of comparisonScenarios) {
        const existing = await CostComparison.findOne({
            customer: users.customer._id,
            repairCase: repairCase._id,
            scenarioName: scenario.scenarioName,
        });

        if (!existing) {
            await saveComparison(users.customer._id, {
                repairCaseId: String(repairCase._id),
                quotationVersion: acceptedQuotation.version,
                replacementPrice: scenario.replacementPrice,
                budget: scenario.budget,
                scenarioName: scenario.scenarioName,
                preferredOption: scenario.preferredOption,
            });
        }

        console.log(
            `${scenario.scenarioName}: ${scenario.preferredOption}`
        );
    }

    // --------------------------------------------------------
    // F5 - REPAIR EXECUTION
    // --------------------------------------------------------

    console.log("\n========== F5 - REPAIR EXECUTION ==========");

    const technician = users.technician;
    const manager = users.manager;

    async function persistExecutionPatch(record, patch) {
        if (!patch) return record;

        const versionFilter =
            record.__v === undefined
                ? { __v: { $exists: false } }
                : { __v: record.__v };

        const updated = await CaseRecord.findOneAndUpdate(
            {
                _id: record._id,
                ...versionFilter,
            },
            {
                $set: patch,
                $inc: { __v: 1 },
            },
            {
                returnDocument: "after",
                runValidators: true,
            }
        ).lean();

        if (!updated) {
            throw new Error(
                "F5 execution update conflicted with another case update. Rerun the demo seeder."
            );
        }

        return updated;
    }

    let executionRecord = await CaseRecord.findById(repairCase._id).lean();

    if (!executionRecord) {
        throw new Error("F5 execution could not load the source repair case.");
    }

    if (!["Approved", "In repair", "Quality check", "Ready for return"].includes(
        executionRecord.status
    )) {
        throw new Error(
            `F5 cannot execute this case in its current status: ${executionRecord.status}`
        );
    }

    if (!executionRecord.intake?.receivedAt) {
        await CaseRecord.updateOne(
            { _id: executionRecord._id },
            {
                $set: {
                    "intake.receivedAt": daysAgo(2),
                },
                $inc: { __v: 1 },
            }
        );

        executionRecord = await CaseRecord.findById(
            executionRecord._id
        ).lean();
    }

    if (executionRecord.status !== "Ready for return") {
        if (
            String(executionRecord.assignedTechnician || "") !==
            String(technician._id)
        ) {
            const assignment = workflow.assignmentPatch(
                executionRecord,
                {
                    expectedVersion:
                        executionRecord.__v === undefined
                            ? 0
                            : executionRecord.__v,
                    technicianId: String(technician._id),
                },
                manager,
                technician
            );

            executionRecord = await persistExecutionPatch(
                executionRecord,
                assignment
            );
        }

        if (
            executionRecord.status === "Approved" ||
            executionRecord.status === "In repair"
        ) {
            const previousTasks = executionRecord.execution?.tasks || [];

            const tasks = previousTasks.length
                ? previousTasks.map((task) => ({
                    ...(task.id ? { id: task.id } : {}),
                    title: task.title,
                    status: "Done",
                    notes: "Completed and verified by the assigned technician.",
                    blockedReason: "",
                }))
                : [
                    {
                        title: "Device disassembly and initial inspection",
                        status: "Done",
                        notes: "Completed and documented.",
                    },
                    {
                        title: "Approved component repair and replacement",
                        status: "Done",
                        notes: "Repair completed within the accepted quotation scope.",
                    },
                    {
                        title: "Reassembly and functional verification",
                        status: "Done",
                        notes: "Device reassembled and functionally verified.",
                    },
                ];

            const work = workflow.workPatch(
                executionRecord,
                {
                    expectedVersion:
                        executionRecord.__v === undefined
                            ? 0
                            : executionRecord.__v,
                    execution: {
                        tasks,
                        progress: 100,
                        workNotes:
                            "All approved repair tasks completed. Device prepared for final quality verification.",
                        delayReason: "",
                    },
                },
                technician,
                technician
            );

            executionRecord = await persistExecutionPatch(
                executionRecord,
                work
            );
        }

        if (executionRecord.status === "In repair") {
            const checks = workflow.REQUIRED_CHECKS.map((name) => ({
                name,
                result: "Pass",
                notes: "Passed during the RepairLoop demonstration quality inspection.",
            }));

            const quality = workflow.qualityPatch(
                executionRecord,
                {
                    expectedVersion:
                        executionRecord.__v === undefined
                            ? 0
                            : executionRecord.__v,
                    checks,
                },
                technician,
                technician
            );

            executionRecord = await persistExecutionPatch(
                executionRecord,
                quality
            );
        }

        if (executionRecord.status === "Quality check") {
            const outcome = workflow.outcomePatch(
                executionRecord,
                {
                    expectedVersion:
                        executionRecord.__v === undefined
                            ? 0
                            : executionRecord.__v,
                    outcome: "Repaired",
                    reason: "",
                },
                technician,
                technician
            );

            executionRecord = await persistExecutionPatch(
                executionRecord,
                outcome
            );
        }
    }

    console.log({
        caseNumber: executionRecord.caseNumber,
        assignedTechnician: technician.fullName,
        status: executionRecord.status,
        progress: executionRecord.execution?.progress,
        outcome: executionRecord.execution?.outcome,
        completedTasks: (executionRecord.execution?.tasks || [])
            .filter((task) => task.status === "Done").length,
        qualityChecks: (executionRecord.execution?.checks || [])
            .filter((check) => check.result === "Pass").length,
    });

    // --------------------------------------------------------
    // F5-F8 VERIFICATION
    // --------------------------------------------------------

    section("VERIFYING F5-F8");

    const [
        purchaseOrders,
        invoices,
        payments,
        comparisons,
        finalCase,
    ] = await Promise.all([
        purchaseModels.find({
            createdBy: users.inventory._id,
            "selectedOffer.reference": {
                $in: [
                    "DEMO-F6-ONEPLUS-001",
                    "DEMO-F6-A14-001",
                ],
            },
        }).lean(),

        Invoice.find({
            repairCase: repairCase._id,
            quotationVersion: acceptedQuotation.version,
        }).lean(),

        Payment.find({
            invoice: invoice._id,
        }).lean(),

        CostComparison.find({
            customer: users.customer._id,
            repairCase: repairCase._id,
        }).lean(),

        CaseRecord.findById(repairCase._id).lean(),
    ]);

    const result = {
        F5: {
            caseStatus: finalCase?.status,
            outcome: finalCase?.execution?.outcome,
            progress: finalCase?.execution?.progress,
            qualityChecksPassed: (finalCase?.execution?.checks || [])
                .filter((check) => check.result === "Pass").length,
        },
        F6: {
            purchaseOrders: purchaseOrders.length,
            pending: purchaseOrders.filter(
                (order) => order.approvalStatus === "PENDING"
            ).length,
            approved: purchaseOrders.filter(
                (order) => order.approvalStatus === "APPROVED"
            ).length,
            rejected: purchaseOrders.filter(
                (order) => order.approvalStatus === "REJECTED"
            ).length,
        },
        F7: {
            invoices: invoices.length,
            payments: payments.length,
            invoiceStatus: invoice.status,
            paidAmountBDT: invoice.paidAmountPaisa / 100,
            outstandingBDT: invoice.outstandingAmountPaisa / 100,
        },
        F8: {
            comparisons: comparisons.length,
        },
    };

    console.log(JSON.stringify(result, null, 2));

    if (
        finalCase?.status !== "Ready for return" ||
        finalCase?.execution?.outcome !== "Repaired" ||
        finalCase?.execution?.progress !== 100 ||
        result.F5.qualityChecksPassed < 3 ||
        result.F6.purchaseOrders < 3 ||
        result.F6.pending < 1 ||
        result.F6.approved < 1 ||
        result.F6.rejected < 1 ||
        invoices.length !== 1 ||
        payments.length < 1 ||
        invoice.status !== "Partially Paid" ||
        invoice.paidAmountPaisa <= 0 ||
        invoice.outstandingAmountPaisa <= 0 ||
        comparisons.length < 3
    ) {
        throw new Error("F5-F8 verification failed. Review the feature counts.");
    }

    console.log("F5-F8 verification passed.");
}

// ============================================================
// F9-F12 - REWORK, REPORTS, SUPPLIER CLAIMS, REPLENISHMENT
// ============================================================

async function seedF9ToF12(users) {
    const mongoose = require("mongoose");

    const RepairCase = require("../src/models/RepairCase");
    const Part = require("../src/models/Part");
    const User = require("../src/models/User");
    const Invoice = require("../src/models/Invoice");
    const Payment = require("../src/models/Payment");

    section("F9-F12 - CONNECTED DEMO DATA");

    // --------------------------------------------------------
    // F9 - FAILED TEST REWORK
    // --------------------------------------------------------

    console.log("\n========== F9 - FAILED-TEST REWORK ==========");

    const ReworkCase = require("../src/modules/rework/CaseRecord");
    const reworkWorkflow = require("../src/modules/rework/workflow");

    const reworkCaseNumber = "RL-DEMO-2026-109";
    const reworkCaseId = makeId("F9-REWORK-CASE-109");

    let reworkCase = await ReworkCase.findOne({
        caseNumber: reworkCaseNumber,
    }).lean();

    if (!reworkCase) {
        const now = daysAgo(8);

        reworkCase = {
            _id: reworkCaseId,
            __v: 0,
            caseNumber: reworkCaseNumber,
            customerUser: users.customer._id,
            assignedTechnician: users.technician._id,

            customer: {
                name: users.customer.fullName,
            },

            device: {
                category: "Smartphone",
                brand: "Samsung",
                model: "Samsung Galaxy A54",
                reportedFaults: "Intermittent display and charging issue.",
            },

            intake: {
                receivedAt: now,
            },

            diagnosis: {
                unrepairable: false,
                findings:
                    "Display connector instability detected during inspection.",
            },

            quotations: [
                {
                    version: 1,
                    status: "Accepted",
                    scope:
                        "Display connector inspection, reseating and functional testing.",
                    items: [],
                    createdAt: daysAgo(7),
                },
            ],

            status: "Quality check",

            execution: {
                outcome: "Pending",
                stage: "Quality check",
                progress: 100,
                workRevision: 1,
                checksWorkRevision: 1,
                checksQuotationVersion: 1,
                checksRecordedAt: daysAgo(2),
                checksRecordedBy: users.technician._id,

                checks: [
                    {
                        name: "Power-on test",
                        result: "Pass",
                        notes: "Device powers on normally.",
                    },
                    {
                        name: "Display functionality",
                        result: "Fail",
                        notes:
                            "Display intermittently loses connection during testing.",
                    },
                    {
                        name: "Charging test",
                        result: "Pass",
                        notes: "Charging test completed successfully.",
                    },
                ],

                checkHistory: [],
                tasks: [
                    {
                        title: "Initial device inspection",
                        status: "Done",
                    },
                ],

                partsUsed: [],
                workLog: [],
            },
        };

        const actor = users.manager;
        const technician = users.technician;

        const opened = reworkWorkflow.openPatch(
            reworkCase,
            {
                expectedVersion: 0,
                technicianId: String(technician._id),
                reason:
                    "The display functionality test failed because of intermittent connector instability. Corrective work and a repeat inspection are required.",
            },
            actor,
            technician,
            daysAgo(1)
        );

        reworkCase = {
            ...reworkCase,
            ...opened,
            __v: 1,
        };

        const planned = reworkWorkflow.planPatch(
            reworkCase,
            {
                expectedVersion: 1,
                technicianId: String(technician._id),

                tasks: [
                    {
                        title: "Inspect and reseat display connector",
                        status: "Done",
                        action:
                            "Inspected the display connector, reseated the connection and secured the connector.",
                    },
                    {
                        title: "Verify display stability",
                        status: "Done",
                        action:
                            "Completed corrective checks and confirmed stable display operation.",
                    },
                ],

                requiredParts: [],

                notes:
                    "Connector reseated and display connection checked. Ready for repeat quality inspection.",
            },
            actor,
            technician,
            [],
            new Date()
        );

        reworkCase = {
            ...reworkCase,
            ...planned,
            __v: 2,
        };

        const submitted = reworkWorkflow.submitPatch(
            reworkCase,
            {
                expectedVersion: 2,
            },
            actor,
            technician,
            new Date()
        );

        reworkCase = {
            ...reworkCase,
            ...submitted,
            __v: 3,
        };

        await ReworkCase.create(reworkCase);
    }

    console.log(
        `${reworkCaseNumber}: ${reworkCase.rework?.state || "Existing"}`
    );

    // --------------------------------------------------------
    // F10 - REPAIR OPERATIONS REPORTS
    // --------------------------------------------------------

    console.log("\n========== F10 - REPAIR OPERATIONS REPORTS ==========");

    const reportService = require("../src/modules/reports/report");

    const [reportCases, reportInvoices, reportPayments, reportUsers] =
        await Promise.all([
            RepairCase.find({}).lean(),
            Invoice.find({}).lean(),
            Payment.find({}).lean(),
            User.find({}).lean(),
        ]);

    const reportFilters = reportService.filters({});

    const report = reportService.build(
        reportCases,
        reportInvoices,
        reportPayments,
        reportUsers,
        reportFilters,
        new Date()
    );

    console.log("Report aggregation completed.");
    console.log("Received cases:", report.summary.receivedCases);
    console.log("Completed repairs:", report.summary.completedRepairs);
    console.log("Waiting cases:", report.summary.waitingCases);
    console.log("Inspected cases:", report.summary.inspectedCases);
    console.log("Report rows:", report.rows.length);

    // --------------------------------------------------------
    // F11 - SUPPLIER CLAIMS
    // --------------------------------------------------------

    console.log("\n========== F11 - SUPPLIER CLAIMS ==========");

    const PurchaseOrder = require("../src/models/PurchaseOrder");
    const PurchaseReceipt = require("../src/models/PurchaseReceipt");
    const SupplierClaim = require("../src/models/SupplierClaim");
    const SupplierClaimEvent = require("../src/models/SupplierClaimEvent");
    const SupplierClaimSettlement = require("../src/models/SupplierClaimSettlement");

    const {
        createSupplierClaim,
        submitSupplierClaim,
        recordSupplierClaimResponse,
        decideSupplierClaim,
    } = require("../src/services/supplierClaimService");

    const {
        recordSupplierClaimCredit,
    } = require("../src/services/supplierClaimSettlementService");

    const {
        closeSupplierClaim,
    } = require("../src/services/supplierClaimClosureService");

    const claimOrder = await PurchaseOrder.findOne({
        createdBy: users.inventory._id,
        "selectedOffer.reference": "DEMO-F6-ONEPLUS-001",
        orderedQuantity: 3,
        approvalStatus: "APPROVED",
    });

    if (!claimOrder) {
        throw new Error(
            "F11 requires the approved F6 OnePlus purchase order."
        );
    }

    // The demo database simulates a supplier-email-accepted order.
    // No real email is sent by this operation.
    if (claimOrder.emailStatus !== "SENT") {
        claimOrder.emailStatus = "SENT";
        claimOrder.emailAcceptedAt = new Date();
        await claimOrder.save();
    }

    const receiptOperationKey = "RL-DEMO-F11-RECEIPT-001";

    let claimReceipt = await PurchaseReceipt.findOne({
        operationKey: receiptOperationKey,
    });

    if (!claimReceipt) {
        claimReceipt = await PurchaseReceipt.create({
            purchaseOrder: claimOrder._id,
            part: claimOrder.part,

            acceptedQuantity: 0,
            damagedQuantity: 1,
            incorrectQuantity: 0,
            shortageQuantity: 0,

            reason:
                "One item arrived with physical damage during the demonstration delivery.",
            receivedAt: daysAgo(2),
            recordedBy: users.inventory._id,
            operationKey: receiptOperationKey,
        });
    }

    const claimOperationKey = "RL-DEMO-F11-CLAIM-001";

    let supplierClaim = await SupplierClaim.findOne({
        operationKey: claimOperationKey,
    });

    if (!supplierClaim) {
        supplierClaim = await createSupplierClaim({
            receiptId: claimReceipt._id,
            origin: "DAMAGED_ON_ARRIVAL",
            quantity: 1,
            defectDescription:
                "Replacement screen assembly arrived physically damaged.",
            evidenceNote:
                "Damage documented during incoming inspection.",
            requestedResolution: "CREDIT",
            createdBy: users.inventory._id,
            operationKey: claimOperationKey,
        });
    }

    const claimId = supplierClaim._id;

    if (supplierClaim.status === "OPEN") {
        await submitSupplierClaim({
            claimId,
            recordedBy: users.inventory._id,
            note: "Submitted the damaged-on-arrival supplier claim.",
            operationKey: "RL-DEMO-F11-SUBMIT-001",
        });
    }

    let responseEvent = await SupplierClaimEvent.findOne({
        claim: claimId,
        type: "SUPPLIER_RESPONSE",
    });

    if (!responseEvent) {
        await recordSupplierClaimResponse({
            claimId,
            recordedBy: users.inventory._id,
            note:
                "Supplier acknowledged the reported damage and accepted the credit request for review.",
            operationKey: "RL-DEMO-F11-RESPONSE-001",
        });
    }

    supplierClaim = await SupplierClaim.findById(claimId);

    if (supplierClaim.status === "SUBMITTED") {
        await decideSupplierClaim({
            claimId,
            recordedBy: users.manager._id,
            note:
                "Approved the supplier credit after reviewing the damaged delivery evidence.",
            operationKey: "RL-DEMO-F11-DECISION-001",
            decision: "APPROVED",
            approvedResolution: "CREDIT",
            returnRequired: false,
        });
    }

    supplierClaim = await SupplierClaim.findById(claimId);

    if (supplierClaim.status === "APPROVED") {
        const existingCredit = await SupplierClaimSettlement.findOne({
            claim: claimId,
            type: "CREDIT",
        });

        if (!existingCredit) {
            await recordSupplierClaimCredit({
                claimId,
                quantity: 1,
                recordedBy: users.manager._id,
                operationKey: "RL-DEMO-F11-CREDIT-001",
                externalReference: "SUPPLIER-CREDIT-RL-DEMO-001",
                note:
                    "Supplier credit recorded for one damaged item.",
                occurredAt: new Date().toISOString(),
                amountMinor: supplierClaim.unitCostMinor,
            });
        }

        supplierClaim = await SupplierClaim.findById(claimId);

        if (supplierClaim.status !== "CLOSED") {
            await closeSupplierClaim({
                claimId,
                recordedBy: users.manager._id,
                note:
                    "Supplier credit settlement completed and claim closed.",
                operationKey: "RL-DEMO-F11-CLOSE-001",
            });
        }
    }

    supplierClaim = await SupplierClaim.findById(claimId);

    console.log(
        `${supplierClaim.claimNumber || supplierClaim._id}: ${supplierClaim.status}`
    );

    // --------------------------------------------------------
    // F12 - STOCK REPLENISHMENT PLANNING
    // --------------------------------------------------------

    console.log("\n========== F12 - REPLENISHMENT PLANNING ==========");

    const ReplenishmentPlan = require("../src/models/ReplenishmentPlan");

    const {
        getReplenishmentSuggestions,
    } = require("../src/services/replenishmentSuggestionService");

    const {
        createReplenishmentPlan,
        reviewReplenishmentPlan,
    } = require("../src/services/replenishmentPlanService");

    const replenishmentPart = await Part.findOne({
        partCode: "RL-DEMO-USB-003",
    });

    if (!replenishmentPart) {
        throw new Error(
            "F12 could not find the F2 USB-C charging port inventory part."
        );
    }

    const planOperationKey = "RL-DEMO-F12-PLAN-001";

    let replenishmentPlan = await ReplenishmentPlan.findOne({
        operationKey: planOperationKey,
    });

    if (!replenishmentPlan) {
        const suggestions = await getReplenishmentSuggestions([
            {
                partId: String(replenishmentPart._id),
                targetLevel: 8,
            },
        ]);

        const suggestion = suggestions.items[0];

        if (!suggestion || suggestion.suggestedQuantity < 1) {
            throw new Error(
                "F12 did not produce a positive replenishment suggestion."
            );
        }

        replenishmentPlan = await createReplenishmentPlan({
            title: "RepairLoop Demo - Charging Port Replenishment",
            note:
                "Replenishment plan for the low-stock USB-C charging port assembly.",
            createdBy: users.inventory._id,
            operationKey: planOperationKey,

            items: [
                {
                    partId: String(replenishmentPart._id),
                    targetLevel: 8,
                    plannedQuantity: suggestion.suggestedQuantity,
                },
            ],
        });
    }

    if (replenishmentPlan.status === "PENDING") {
        replenishmentPlan = await reviewReplenishmentPlan({
            planId: replenishmentPlan._id,
            reviewerId: users.manager._id,
            decision: "APPROVED",
            reviewReason:
                "Approved to restore the charging port inventory to the planned target level.",
        });
    }

    console.log(
        `${replenishmentPlan.title}: ${replenishmentPlan.status}`
    );

    console.log(
        "Planned replenishment quantity:",
        replenishmentPlan.items.reduce(
            (total, item) => total + item.plannedQuantity,
            0
        )
    );

    // --------------------------------------------------------
    // FINAL VERIFICATION
    // --------------------------------------------------------

    console.log("\n========== F9-F12 VERIFICATION ==========");

    const [verifiedRework, verifiedClaim, verifiedPlan] =
        await Promise.all([
            ReworkCase.findOne({
                caseNumber: reworkCaseNumber,
            }).lean(),

            SupplierClaim.findOne({
                operationKey: claimOperationKey,
            }).lean(),

            ReplenishmentPlan.findOne({
                operationKey: planOperationKey,
            }).lean(),
        ]);

    const [claimEvents, claimSettlements] = await Promise.all([
        SupplierClaimEvent.countDocuments({
            claim: verifiedClaim._id,
        }),

        SupplierClaimSettlement.countDocuments({
            claim: verifiedClaim._id,
        }),
    ]);

    if (
        !verifiedRework ||
        verifiedRework.rework?.state !== "Awaiting retest"
    ) {
        throw new Error("F9 verification failed.");
    }

    if (
        !verifiedClaim ||
        verifiedClaim.status !== "CLOSED" ||
        claimEvents < 4 ||
        claimSettlements < 1
    ) {
        throw new Error("F11 verification failed.");
    }

    if (!verifiedPlan || verifiedPlan.status !== "APPROVED") {
        throw new Error("F12 verification failed.");
    }

    console.log("F9: Rework opened, corrective plan saved, awaiting retest.");
    console.log("F10: Operations report aggregation completed.");
    console.log("F11: Supplier claim approved, credited and closed.");
    console.log("F12: Replenishment plan created and approved.");
    console.log("F9-F12 verification passed.");
}
