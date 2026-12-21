const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

// These offers are local fixtures. No emails are sent.
process.env.NODE_ENV = "development";
process.env.ENABLE_PURCHASE_DEMO_OFFERS = "true";

const Part = require("../src/models/Part");
const StockMovement = require("../src/models/StockMovement");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const ReplenishmentPlan = require("../src/models/ReplenishmentPlan");

const {
    createReplenishmentPlan,
    reviewReplenishmentPlan,
} = require("../src/services/replenishmentPlanService");

const {
    createPurchaseOrder,
    reviewPurchaseOrder,
} = require("../src/services/purchaseOrderService");

const databaseName =
    `f12buy_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

const officerId = new mongoose.Types.ObjectId();
const managerId = new mongoose.Types.ObjectId();

const offerReference = "DEMO-F6-ONEPLUS-001";

let databaseReady = false;
let passed = 0;
let part;

const test = async (name, action) => {
    await action();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const expectStatus = (status) => (error) =>
    error.statusCode === status;

const makePlan = async (quantity = 4, decision = "APPROVED") => {
    const plan = await createReplenishmentPlan({
        title: "Temporary purchasing test",
        createdBy: officerId,
        operationKey: crypto.randomUUID(),
        items: [{
            partId: String(part._id),
            targetLevel: quantity,
            plannedQuantity: quantity,
            adjustmentReason: "Independent test purchasing requirement.",
        }],
    });

    if (!decision) {
        return plan;
    }

    return reviewReplenishmentPlan({
        planId: plan._id,
        reviewerId: managerId,
        decision,
        reviewReason: "Temporary test decision.",
    });
};

const orderInput = (plan, quantity = 1) => ({
    planId: plan._id,
    itemId: plan.items[0]._id,
    offerReference,
    orderedQuantity: quantity,
    createdBy: officerId,
    operationKey: crypto.randomUUID(),
});

const main = async () => {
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

    part = await Part.create({
        partCode: "TEST-ONEPLUS-NORD-SCREEN",
        name: "OnePlus Nord Screen",
        description: "Temporary purchasing test part.",
        compatibleModels: ["OnePlus Nord"],
        unitCost: 2700,
        reorderLevel: 4,
    });

    await Part.create({
        partCode: "TEST-A14-SCREEN",
        name: "Samsung Galaxy A14 Screen",
        description: "Temporary second test part.",
        compatibleModels: ["Samsung Galaxy A14"],
        unitCost: 2500,
        reorderLevel: 5,
    });

    await test("Pending and rejected plans cannot prepare orders.", async () => {
        for (const decision of [null, "REJECTED"]) {
            const plan = await makePlan(4, decision);

            await assert.rejects(
                createPurchaseOrder(orderInput(plan)),
                expectStatus(409)
            );
        }

        assert.equal(await PurchaseOrder.countDocuments(), 0);
    });

    await test("Wrong supplier parts and wrong plan items are rejected.", async () => {
        const plan = await makePlan();

        await assert.rejects(
            createPurchaseOrder({
                ...orderInput(plan),
                offerReference: "DEMO-F6-A14-001",
            }),
            expectStatus(409)
        );

        await assert.rejects(
            createPurchaseOrder({
                ...orderInput(plan),
                itemId: new mongoose.Types.ObjectId(),
            }),
            expectStatus(404)
        );
    });

    await test("An approved plan creates a pending F6 order with links.", async () => {
        const plan = await makePlan();
        const order = await createPurchaseOrder(orderInput(plan, 2));

        assert.equal(order.approvalStatus, "PENDING");
        assert.equal(order.emailStatus, "NOT_SENT");
        assert.equal(String(order.replenishmentPlan), String(plan._id));
        assert.equal(
            String(order.replenishmentItem),
            String(plan.items[0]._id)
        );
        assert.equal(String(order.createdBy), String(officerId));
        assert.equal(order.orderedQuantity, 2);
    });

    await test("Combined orders cannot exceed the approved plan quantity.", async () => {
        const plan = await makePlan(4);

        await createPurchaseOrder(orderInput(plan, 3));

        await assert.rejects(
            createPurchaseOrder(orderInput(plan, 2)),
            expectStatus(409)
        );

        await createPurchaseOrder(orderInput(plan, 1));

        assert.equal(
            await PurchaseOrder.countDocuments({
                replenishmentPlan: plan._id,
            }),
            2
        );
    });

    await test("A repeated operation key cannot create another order.", async () => {
        const plan = await makePlan(4);
        const input = orderInput(plan, 1);

        await createPurchaseOrder(input);

        await assert.rejects(
            createPurchaseOrder(input),
            expectStatus(409)
        );

        assert.equal(
            await PurchaseOrder.countDocuments({
                replenishmentPlan: plan._id,
            }),
            1
        );
    });

    await test("F6 rejection releases the plan purchasing allowance.", async () => {
        const plan = await makePlan(2);
        const order = await createPurchaseOrder(orderInput(plan, 2));

        await reviewPurchaseOrder({
            orderId: order._id,
            reviewerId: managerId,
            decision: "REJECTED",
            reviewReason: "Reject this test order.",
        });

        const replacement = await createPurchaseOrder(
            orderInput(plan, 2)
        );

        assert.equal(replacement.orderedQuantity, 2);
    });

    await test("Cancelled quantities release only the cancelled allowance.", async () => {
        const plan = await makePlan(4);
        const order = await createPurchaseOrder(orderInput(plan, 4));

        await reviewPurchaseOrder({
            orderId: order._id,
            reviewerId: managerId,
            decision: "APPROVED",
            reviewReason: "Approve this test order.",
        });

        // Fixture representing an F6 order after cancellation.
        // This tests allowance reading, not the cancellation endpoint.
        await PurchaseOrder.updateOne(
            { _id: order._id },
            { $set: { cancelledQuantity: 2 } },
            { runValidators: true }
        );

        await assert.rejects(
            createPurchaseOrder(orderInput(plan, 3)),
            expectStatus(409)
        );

        await createPurchaseOrder(orderInput(plan, 2));
    });

    await test("Received units remain allocated to their original plan.", async () => {
        const plan = await makePlan(2);
        const order = await createPurchaseOrder(orderInput(plan, 2));

        await reviewPurchaseOrder({
            orderId: order._id,
            reviewerId: managerId,
            decision: "APPROVED",
            reviewReason: "Approve this test order.",
        });

        // Fixture representing a fully received order.
        await PurchaseOrder.updateOne(
            { _id: order._id },
            { $set: { acceptedQuantity: 2, emailStatus: "SENT" } },
            { runValidators: true }
        );

        await assert.rejects(
            createPurchaseOrder(orderInput(plan, 1)),
            expectStatus(409)
        );
    });

    await test("Concurrent requests cannot both consume the last allowance.", async () => {
        const plan = await makePlan(1);

        const results = await Promise.allSettled([
            createPurchaseOrder(orderInput(plan, 1)),
            createPurchaseOrder(orderInput(plan, 1)),
        ]);

        assert.equal(
            results.filter((result) => result.status === "fulfilled").length,
            1
        );

        const failure = results.find(
            (result) => result.status === "rejected"
        );

        assert.equal(failure.reason.statusCode, 409);

        assert.equal(
            await PurchaseOrder.countDocuments({
                replenishmentPlan: plan._id,
            }),
            1
        );
    });

    await test("An order-save failure rolls back the plan change.", async () => {
        const plan = await makePlan(2);
        const before = await ReplenishmentPlan.findById(plan._id).lean();

        const originalCreate = PurchaseOrder.create;

        PurchaseOrder.create = async () => {
            throw new Error("Forced test save failure.");
        };

        try {
            await assert.rejects(
                createPurchaseOrder(orderInput(plan, 1)),
                /Forced test save failure/
            );
        } finally {
            PurchaseOrder.create = originalCreate;
        }

        const after = await ReplenishmentPlan.findById(plan._id).lean();

        assert.equal(after.operationVersion, before.operationVersion);
        assert.equal(
            await PurchaseOrder.countDocuments({
                replenishmentPlan: plan._id,
            }),
            0
        );
    });

    await test("Ordinary F6 orders still work without a plan.", async () => {
        const order = await createPurchaseOrder({
            offerReference,
            orderedQuantity: 1,
            createdBy: officerId,
        });

        assert.equal(order.approvalStatus, "PENDING");
        assert.equal(order.replenishmentPlan, undefined);
    });

    await test("Preparing orders does not change usable stock.", async () => {
        const currentPart = await Part.findById(part._id);

        assert.equal(currentPart.availableQuantity, 0);
        assert.equal(await StockMovement.countDocuments(), 0);
    });

    console.log(`All ${passed} replenishment purchasing tests passed.`);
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
                databaseName.startsWith("f12buy_")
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