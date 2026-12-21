const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const Part = require("../src/models/Part");
const StockMovement = require("../src/models/StockMovement");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const ReplenishmentPlan = require("../src/models/ReplenishmentPlan");

const {
    recordStockMovement,
} = require("../src/services/stockService");

const {
    calculateReplenishment,
} = require("../src/utils/replenishmentUtils");

const {
    getReplenishmentSuggestions,
} = require("../src/services/replenishmentSuggestionService");

const {
    createReplenishmentPlan,
    reviewReplenishmentPlan,
} = require("../src/services/replenishmentPlanService");

const databaseName =
    `f12test_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

const officerId = new mongoose.Types.ObjectId();
const managerId = new mongoose.Types.ObjectId();

let passed = 0;
let databaseReady = false;

const test = async (name, action) => {
    await action();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const expectStatus = (status) => (error) =>
    error.statusCode === status;

const main = async () => {
    await test("Suggestions subtract stock and existing orders.", () => {
        assert.equal(
            calculateReplenishment({
                targetLevel: 10,
                availableQuantity: 3,
                alreadyOrderedQuantity: 2,
            }),
            5
        );

        assert.equal(
            calculateReplenishment({
                targetLevel: 10,
                availableQuantity: 12,
                alreadyOrderedQuantity: 2,
            }),
            0
        );
    });

    await test("Invalid quantities are rejected.", () => {
        for (const value of [-1, 1.5, "10", NaN, Infinity]) {
            assert.throws(
                () =>
                    calculateReplenishment({
                        targetLevel: value,
                        availableQuantity: 3,
                        alreadyOrderedQuantity: 2,
                    }),
                expectStatus(400)
            );
        }
    });

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing from server/.env.");
    }

    await mongoose.connect(process.env.MONGO_URI, {
        dbName: databaseName,
    });

    databaseReady = true;

    for (const model of [
        Part,
        StockMovement,
        PurchaseOrder,
        ReplenishmentPlan,
    ]) {
        await model.init();
    }

    const part = await Part.create({
        partCode: "F12-TEST-SCREEN",
        name: "F12 Test Screen",
        description: "Temporary replenishment test part.",
        compatibleModels: ["F12 Test Phone"],
        unitCost: 100,
        reorderLevel: 4,
    });

    await recordStockMovement({
        partId: part._id,
        type: "OPENING",
        quantity: 8,
        reason: "Temporary opening stock.",
        recordedBy: officerId,
        operationKey: crypto.randomUUID(),
    });

    await recordStockMovement({
        partId: part._id,
        type: "REPAIR_ISSUE",
        quantity: 2,
        reason: "Temporary recorded repair consumption.",
        recordedBy: officerId,
        operationKey: crypto.randomUUID(),
        reference: "F12-TEST-REPAIR",
    });

    const makeOrder = (overrides) =>
        PurchaseOrder.create({
            part: part._id,
            selectedOffer: {
                source: "DEMO",
                reference: "F12-TEST-OFFER",
                supplierName: "Temporary Test Supplier",
                specification: "F12 compatible screen",
                offeredQuantity: 100,
                unitCostMinor: 10000,
                deliveryChargeMinor: 0,
                expectedDeliveryDate: new Date(),
                warrantyTerms: "Test warranty",
            },
            orderedQuantity: 2,
            createdBy: officerId,
            ...overrides,
        });

    await makeOrder({
        approvalStatus: "PENDING",
        orderedQuantity: 2,
    });

    await makeOrder({
        approvalStatus: "APPROVED",
        orderedQuantity: 3,
        acceptedQuantity: 1,
        cancelledQuantity: 1,
    });

    await makeOrder({
        approvalStatus: "REJECTED",
        orderedQuantity: 10,
    });

    const targets = [{
        partId: String(part._id),
        targetLevel: 10,
    }];

    await test(
        "Suggestions include repair usage and correct outstanding quantities.",
        async () => {
            const snapshot =
                await getReplenishmentSuggestions(targets);

            const item = snapshot.items[0];

            assert.equal(item.availableQuantity, 6);
            assert.equal(item.recentConsumption, 2);
            assert.equal(item.pendingOutstandingQuantity, 2);
            assert.equal(item.approvedOutstandingQuantity, 1);
            assert.equal(item.alreadyOrderedQuantity, 3);
            assert.equal(item.suggestedQuantity, 1);

            assert.equal(
                await ReplenishmentPlan.countDocuments(),
                0
            );
        }
    );

    await test("Duplicate and missing parts are rejected.", async () => {
        await assert.rejects(
            getReplenishmentSuggestions([targets[0], targets[0]]),
            expectStatus(400)
        );

        await assert.rejects(
            getReplenishmentSuggestions([{
                partId: String(new mongoose.Types.ObjectId()),
                targetLevel: 10,
            }]),
            expectStatus(404)
        );
    });

    const planInput = {
        title: "Temporary restocking plan",
        note: "Isolated automated test.",
        createdBy: officerId,
        operationKey: crypto.randomUUID(),
        items: [{
            partId: String(part._id),
            targetLevel: 10,
            plannedQuantity: 1,
        }],
    };

    let plan;

    await test("A plan stores the calculated stock snapshot.", async () => {
        plan = await createReplenishmentPlan(planInput);

        assert.equal(plan.status, "PENDING");
        assert.equal(plan.items[0].availableQuantity, 6);
        assert.equal(plan.items[0].recentConsumption, 2);
        assert.equal(plan.items[0].suggestedQuantity, 1);
        assert.equal(plan.items[0].plannedQuantity, 1);
    });

    await test("Duplicate creation cannot create a second plan.", async () => {
        await assert.rejects(
            createReplenishmentPlan(planInput),
            expectStatus(409)
        );

        assert.equal(await ReplenishmentPlan.countDocuments(), 1);
    });

    await test("Changing a suggestion requires a reason.", async () => {
        await assert.rejects(
            createReplenishmentPlan({
                ...planInput,
                operationKey: crypto.randomUUID(),
                items: [{
                    ...planInput.items[0],
                    plannedQuantity: 2,
                }],
            }),
            expectStatus(409)
        );
    });

    let adjustedPlan;

    await test("An explained quantity change is preserved.", async () => {
        adjustedPlan = await createReplenishmentPlan({
            ...planInput,
            operationKey: crypto.randomUUID(),
            items: [{
                ...planInput.items[0],
                plannedQuantity: 2,
                adjustmentReason: "One extra unit for expected demand.",
            }],
        });

        assert.equal(adjustedPlan.items[0].suggestedQuantity, 1);
        assert.equal(adjustedPlan.items[0].plannedQuantity, 2);
        assert.ok(adjustedPlan.items[0].adjustmentReason);
    });

    await test("The creator cannot review their own plan.", async () => {
        await assert.rejects(
            reviewReplenishmentPlan({
                planId: plan._id,
                reviewerId: officerId,
                decision: "APPROVED",
                reviewReason: "Self-review test.",
            }),
            expectStatus(403)
        );
    });

    await test("Approval records the reviewer and decision.", async () => {
        const approved = await reviewReplenishmentPlan({
            planId: plan._id,
            reviewerId: managerId,
            decision: "APPROVED",
            reviewReason: "Required stock is justified.",
        });

        assert.equal(approved.status, "APPROVED");
        assert.equal(String(approved.reviewedBy), String(managerId));
        assert.ok(approved.reviewedAt);
        assert.equal(
            approved.reviewReason,
            "Required stock is justified."
        );

        await assert.rejects(
            reviewReplenishmentPlan({
                planId: plan._id,
                reviewerId: managerId,
                decision: "REJECTED",
                reviewReason: "Attempt to review twice.",
            }),
            expectStatus(409)
        );
    });

    await test("A Manager can reject another pending plan.", async () => {
        const rejected = await reviewReplenishmentPlan({
            planId: adjustedPlan._id,
            reviewerId: managerId,
            decision: "REJECTED",
            reviewReason: "The extra quantity is not justified.",
        });

        assert.equal(rejected.status, "REJECTED");
    });

    await test("Planning and review do not change stock or create orders.", async () => {
        const currentPart = await Part.findById(part._id);

        assert.equal(currentPart.availableQuantity, 6);
        assert.equal(await StockMovement.countDocuments(), 2);
        assert.equal(await PurchaseOrder.countDocuments(), 3);
    });

    console.log(`All ${passed} replenishment tests passed.`);
};

main()
    .catch((error) => {
        console.error("FAIL:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        try {
            if (
                databaseReady &&
                mongoose.connection.name === databaseName &&
                databaseName.startsWith("f12test_")
            ) {
                await mongoose.connection.dropDatabase();
                console.log("Temporary test database removed.");
            }
        } catch (error) {
            console.error("Cleanup failed:", error.message);
            process.exitCode = 1;
        } finally {
            await mongoose.disconnect();
        }
    });