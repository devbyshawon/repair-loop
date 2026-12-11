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
const PurchaseReceipt = require("../src/models/PurchaseReceipt");
const PurchaseCancellation = require("../src/models/PurchaseCancellation");

const {
    recordStockMovement,
} = require("../src/services/stockService");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const {
    cancelOutstandingQuantity,
} = require("../src/services/purchaseCancellationService");

const testDatabaseName =
    `f6cancel_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;

const actorId = new mongoose.Types.ObjectId();
let passed = 0;

const createFixture = async (overrides = {}) => {
    const part = await Part.create({
        partCode: `TEST-${crypto.randomUUID()}`,
        name: "Temporary cancellation test part",
        description: "Isolated cancellation test only",
        compatibleModels: ["Test model"],
        unitCost: 100,
        reorderLevel: 2,
    });

    await recordStockMovement({
        partId: part._id,
        type: "OPENING",
        quantity: 3,
        reason: "Temporary test opening stock",
        recordedBy: actorId,
        operationKey: crypto.randomUUID(),
    });

    // Simulated email status for isolated service tests.
    // This script never sends emails.
    const order = await PurchaseOrder.create({
        part: part._id,
        createdBy: actorId,
        orderedQuantity: 5,
        approvalStatus: "APPROVED",
        emailStatus: "SENT",
        emailAcceptedAt: new Date(),
        selectedOffer: {
            source: "DEMO",
            reference: `TEST-${crypto.randomUUID()}`,
            supplierName: "Temporary test supplier",
            specification: "Cancellation service testing",
            offeredQuantity: 5,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Test only",
        },
        ...overrides,
    });

    return { part, order };
};

const cancel = (fixture, overrides = {}) =>
    cancelOutstandingQuantity({
        orderId: fixture.order._id.toString(),
        cancelledBy: actorId.toString(),
        quantity: 1,
        reason: "Isolated cancellation test",
        operationKey: crypto.randomUUID(),
        ...overrides,
    });

const deliver = (fixture, quantity) =>
    recordPurchaseReceipt({
        orderId: fixture.order._id.toString(),
        recordedBy: actorId.toString(),
        acceptedQuantity: quantity,
        reason: "Isolated delivery and cancellation test",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
    });

const expectStatus = (statusCode) => (error) => {
    assert.equal(error.statusCode, statusCode);
    return true;
};

const readState = async (fixture) => {
    const part = await Part.findById(fixture.part._id);
    const order = await PurchaseOrder.findById(fixture.order._id);

    return {
        stock: part.availableQuantity,
        accepted: order.acceptedQuantity,
        cancelled: order.cancelledQuantity,
        version: order.operationVersion,
        cancellations: await PurchaseCancellation.countDocuments({
            purchaseOrder: order._id,
        }),
        receipts: await PurchaseReceipt.countDocuments({
            purchaseOrder: order._id,
        }),
        movements: await StockMovement.countDocuments({
            part: part._id,
            type: "RECEIPT",
        }),
    };
};

const initialState = {
    stock: 3,
    accepted: 0,
    cancelled: 0,
    version: 0,
    cancellations: 0,
    receipts: 0,
    movements: 0,
};

const test = async (name, action) => {
    await action();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const runTests = async () => {
    await test("partial cancellation records its reason without changing stock.", async () => {
        const fixture = await createFixture();

        const { cancellation } = await cancel(fixture, {
            quantity: 2,
            reason: "  No longer required  ",
        });

        assert.deepEqual(await readState(fixture), {
            ...initialState,
            cancelled: 2,
            version: 1,
            cancellations: 1,
        });

        assert.equal(cancellation.reason, "No longer required");
        assert.equal(cancellation.quantity, 2);
        assert.equal(
            cancellation.cancelledBy.toString(),
            actorId.toString()
        );
        assert.equal(
            cancellation.purchaseOrder.toString(),
            fixture.order._id.toString()
        );
    });

    await test("accepted deliveries remain in stock when the remainder is cancelled.", async () => {
        const fixture = await createFixture();

        await deliver(fixture, 2);
        await cancel(fixture, { quantity: 3 });

        const expected = {
            stock: 5,
            accepted: 2,
            cancelled: 3,
            version: 2,
            cancellations: 1,
            receipts: 1,
            movements: 1,
        };

        assert.deepEqual(await readState(fixture), expected);

        await assert.rejects(
            cancel(fixture),
            expectStatus(409)
        );

        await assert.rejects(
            deliver(fixture, 1),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), expected);
    });

    await test("cancellation cannot include quantities already accepted.", async () => {
        const fixture = await createFixture();

        await deliver(fixture, 2);
        const before = await readState(fixture);

        await assert.rejects(
            cancel(fixture, { quantity: 4 }),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);
    });

    await test("duplicate cancellation submissions are rejected.", async () => {
        const fixture = await createFixture();
        const operationKey = crypto.randomUUID();

        await cancel(fixture, {
            quantity: 2,
            operationKey,
        });

        const before = await readState(fixture);

        await assert.rejects(
            cancel(fixture, {
                quantity: 2,
                operationKey,
            }),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);
    });

    await test("unapproved orders and uncertain email states block cancellation.", async () => {
        for (const overrides of [
            { approvalStatus: "PENDING", emailStatus: "NOT_SENT" },
            { approvalStatus: "REJECTED", emailStatus: "NOT_SENT" },
            { emailStatus: "SENDING" },
            { emailStatus: "UNKNOWN" },
        ]) {
            const fixture = await createFixture(overrides);

            await assert.rejects(
                cancel(fixture),
                expectStatus(409)
            );

            assert.deepEqual(
                await readState(fixture),
                initialState
            );
        }
    });

    await test("invalid cancellation quantities, reasons and keys are rejected.", async () => {
        const fixture = await createFixture();

        for (const overrides of [
            { quantity: 0 },
            { quantity: -1 },
            { quantity: 1.5 },
            { quantity: "1" },
            { reason: "   " },
            { reason: "x".repeat(1001) },
            { operationKey: "" },
            { operationKey: "x".repeat(101) },
        ]) {
            await assert.rejects(
                cancel(fixture, overrides),
                expectStatus(400)
            );
        }

        assert.deepEqual(await readState(fixture), initialState);
    });

    await test("an approved unsent order can be fully cancelled.", async () => {
        const fixture = await createFixture({
            emailStatus: "NOT_SENT",
            emailAcceptedAt: null,
        });

        await cancel(fixture, { quantity: 5 });

        assert.deepEqual(await readState(fixture), {
            ...initialState,
            cancelled: 5,
            version: 1,
            cancellations: 1,
        });
    });

    await test("concurrent cancellations cannot exceed the outstanding quantity.", async () => {
        const fixture = await createFixture();

        const results = await Promise.allSettled([
            cancel(fixture, { quantity: 3 }),
            cancel(fixture, { quantity: 3 }),
        ]);

        assert.equal(
            results.filter(
                (result) => result.status === "fulfilled"
            ).length,
            1
        );

        const rejected = results.find(
            (result) => result.status === "rejected"
        );

        assert.equal(rejected.reason.statusCode, 409);

        assert.deepEqual(await readState(fixture), {
            ...initialState,
            cancelled: 3,
            version: 1,
            cancellations: 1,
        });
    });

    await test("a concurrent delivery and cancellation preserve quantity and stock consistency.", async () => {
        const fixture = await createFixture();

        const results = await Promise.allSettled([
            deliver(fixture, 3),
            cancel(fixture, { quantity: 3 }),
        ]);

        assert.equal(
            results.filter(
                (result) => result.status === "fulfilled"
            ).length,
            1
        );

        const rejected = results.find(
            (result) => result.status === "rejected"
        );

        assert.equal(rejected.reason.statusCode, 409);

        const state = await readState(fixture);
        const deliveryWon = results[0].status === "fulfilled";

        assert.deepEqual(state, {
            stock: deliveryWon ? 6 : 3,
            accepted: deliveryWon ? 3 : 0,
            cancelled: deliveryWon ? 0 : 3,
            version: 1,
            cancellations: deliveryWon ? 0 : 1,
            receipts: deliveryWon ? 1 : 0,
            movements: deliveryWon ? 1 : 0,
        });
    });
};

const main = async () => {
    if (process.env.NODE_ENV !== "development") {
        throw new Error("Run this test only in development.");
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing.");
    }

    try {
        await mongoose.connect(process.env.MONGO_URI, {
            dbName: testDatabaseName,
            serverSelectionTimeoutMS: 15000,
        });

        assert.equal(mongoose.connection.name, testDatabaseName);

        await Promise.all([
            Part.init(),
            StockMovement.init(),
            PurchaseOrder.init(),
            PurchaseReceipt.init(),
            PurchaseCancellation.init(),
        ]);

        await runTests();

        console.log(`All ${passed} cancellation tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === testDatabaseName &&
                testDatabaseName.startsWith("f6cancel_")
            ) {
                await mongoose.connection.dropDatabase();
                console.log("Temporary test database removed.");
            }
        } finally {
            await mongoose.disconnect();
        }
    }
};

main().catch((error) => {
    console.error("Cancellation tests failed:", {
        name: error.name,
        code: error.code,
        codeName: error.codeName,
        message: error.message,
    });

    process.exitCode = 1;
});