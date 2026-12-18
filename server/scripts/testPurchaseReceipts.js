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

const {
    recordStockMovement,
} = require("../src/services/stockService");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const testDatabaseName =
    `f6receipt_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;

const actorId = new mongoose.Types.ObjectId();
let passed = 0;

const createFixture = async (orderOverrides = {}) => {
    const part = await Part.create({
        partCode: `TEST-${crypto.randomUUID()}`,
        name: "Temporary receipt test part",
        description: "Isolated delivery test only",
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

    // SENT is simulated only inside this temporary test database.
    // No email provider is contacted.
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
            specification: "Receipt service testing",
            offeredQuantity: 5,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Test only",
        },
        ...orderOverrides,
    });

    return { part, order };
};

const deliver = (fixture, overrides = {}) =>
    recordPurchaseReceipt({
        orderId: fixture.order._id.toString(),
        recordedBy: actorId.toString(),
        acceptedQuantity: 1,
        damagedQuantity: 0,
        incorrectQuantity: 0,
        shortageQuantity: 0,
        reason: "Isolated delivery test",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
        ...overrides,
    });

const expectStatus = (statusCode) => (error) => {
    assert.equal(error.statusCode, statusCode);
    return true;
};

const checkState = async (
    fixture,
    { stock, accepted, receipts, movements, version }
) => {
    const part = await Part.findById(fixture.part._id);
    const order = await PurchaseOrder.findById(fixture.order._id);

    assert.equal(part.availableQuantity, stock);
    assert.equal(order.acceptedQuantity, accepted);
    assert.equal(order.cancelledQuantity, 0);

    assert.equal(
        await PurchaseReceipt.countDocuments({
            purchaseOrder: order._id,
        }),
        receipts
    );

    assert.equal(
        await StockMovement.countDocuments({
            part: part._id,
            type: "RECEIPT",
        }),
        movements
    );

    assert.equal(order.operationVersion, version);
};

const unchanged = {
    stock: 3,
    accepted: 0,
    receipts: 0,
    movements: 0,
    version: 0,
};

const test = async (name, action) => {
    await action();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const runTests = async () => {
    await test("accepted items increase stock and link the audit records.", async () => {
        const fixture = await createFixture();
        const result = await deliver(fixture, {
            acceptedQuantity: 2,
        });

        await checkState(fixture, {
            stock: 5,
            accepted: 2,
            receipts: 1,
            movements: 1,
            version: 1,
        });

        const movement = await StockMovement.findById(
            result.receipt.stockMovement
        );

        assert.ok(movement);
        assert.equal(movement.quantity, 2);
        assert.equal(movement.balanceAfter, 5);
        assert.equal(
            movement.reference,
            result.receipt._id.toString()
        );
        assert.equal(
            movement.part.toString(),
            fixture.part._id.toString()
        );
    });

    await test("mixed deliveries add only accepted items to stock.", async () => {
        const fixture = await createFixture();

        const { receipt } = await deliver(fixture, {
            acceptedQuantity: 2,
            damagedQuantity: 1,
            incorrectQuantity: 1,
            shortageQuantity: 1,
        });

        await checkState(fixture, {
            stock: 5,
            accepted: 2,
            receipts: 1,
            movements: 1,
            version: 1,
        });

        assert.equal(receipt.damagedQuantity, 1);
        assert.equal(receipt.incorrectQuantity, 1);
        assert.equal(receipt.shortageQuantity, 1);

        // Unaccepted items remain outstanding for replacement or cancellation.
        const order = await PurchaseOrder.findById(fixture.order._id);

        assert.equal(
            order.orderedQuantity -
                order.acceptedQuantity -
                order.cancelledQuantity,
            3
        );
    });

    await test("damaged, incorrect and missing items leave stock unchanged.", async () => {
        const fixture = await createFixture();

        const { receipt } = await deliver(fixture, {
            acceptedQuantity: 0,
            damagedQuantity: 1,
            incorrectQuantity: 1,
            shortageQuantity: 1,
        });

        await checkState(fixture, {
            stock: 3,
            accepted: 0,
            receipts: 1,
            movements: 0,
            version: 1,
        });

        assert.equal(receipt.stockMovement, null);
    });

    await test("unsent orders cannot receive deliveries.", async () => {
        const fixture = await createFixture({
            emailStatus: "NOT_SENT",
            emailAcceptedAt: null,
        });

        await assert.rejects(
            deliver(fixture),
            expectStatus(409)
        );

        await checkState(fixture, unchanged);
    });

    await test("unapproved orders cannot receive deliveries.", async () => {
        const fixture = await createFixture({
            approvalStatus: "PENDING",
            emailStatus: "NOT_SENT",
            emailAcceptedAt: null,
        });

        await assert.rejects(
            deliver(fixture),
            expectStatus(409)
        );

        await checkState(fixture, unchanged);
    });

    await test("reported quantities cannot exceed the outstanding amount.", async () => {
        const fixture = await createFixture();

        await assert.rejects(
            deliver(fixture, {
                acceptedQuantity: 5,
                damagedQuantity: 1,
            }),
            expectStatus(409)
        );

        await checkState(fixture, unchanged);
    });

    await test("invalid quantities and dates leave all records unchanged.", async () => {
        const fixture = await createFixture();

        for (const overrides of [
            { acceptedQuantity: -1 },
            { acceptedQuantity: 1.5 },
            { acceptedQuantity: 0 },
            { receivedAt: "invalid-date" },
            {
                receivedAt: new Date(
                    Date.now() + 3600000
                ).toISOString(),
            },
            {
                receivedAt: new Date(
                    fixture.order.createdAt.getTime() - 60000
                ).toISOString(),
            },
        ]) {
            await assert.rejects(
                deliver(fixture, overrides),
                expectStatus(400)
            );
        }

        await checkState(fixture, unchanged);
    });

    await test("duplicate submissions cannot increase stock twice.", async () => {
        const fixture = await createFixture();
        const operationKey = crypto.randomUUID();

        await deliver(fixture, {
            acceptedQuantity: 2,
            operationKey,
        });

        await assert.rejects(
            deliver(fixture, {
                acceptedQuantity: 2,
                operationKey,
            }),
            expectStatus(409)
        );

        await checkState(fixture, {
            stock: 5,
            accepted: 2,
            receipts: 1,
            movements: 1,
            version: 1,
        });
    });

    await test("fully received orders reject further deliveries.", async () => {
        const fixture = await createFixture();

        await deliver(fixture, {
            acceptedQuantity: 5,
        });

        await assert.rejects(
            deliver(fixture),
            expectStatus(409)
        );

        await checkState(fixture, {
            stock: 8,
            accepted: 5,
            receipts: 1,
            movements: 1,
            version: 1,
        });
    });

    await test("concurrent deliveries cannot exceed the order quantity.", async () => {
        const fixture = await createFixture();

        const results = await Promise.allSettled([
            deliver(fixture, { acceptedQuantity: 3 }),
            deliver(fixture, { acceptedQuantity: 3 }),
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

        await checkState(fixture, {
            stock: 6,
            accepted: 3,
            receipts: 1,
            movements: 1,
            version: 1,
        });
    });

    await test("a stock audit failure rolls back the inventory change.", async () => {
        const fixture = await createFixture();
        const operationKey = crypto.randomUUID();

        // Prepare a conflicting audit key in this temporary database.
        await recordStockMovement({
            partId: fixture.part._id,
            type: "RECEIPT",
            quantity: 1,
            reason: "Prepare transaction rollback test",
            recordedBy: actorId,
            operationKey: `purchase-receipt:${operationKey}`,
        });

        // The service saves stock before inserting its stock audit.
        // The duplicate audit key must roll back that stock save.
        await assert.rejects(
            deliver(fixture, {
                acceptedQuantity: 2,
                operationKey,
            }),
            expectStatus(409)
        );

        await checkState(fixture, {
            stock: 4,
            accepted: 0,
            receipts: 0,
            movements: 1,
            version: 0,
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

        assert.equal(
            mongoose.connection.name,
            testDatabaseName
        );

        await Promise.all([
            Part.init(),
            StockMovement.init(),
            PurchaseOrder.init(),
            PurchaseReceipt.init(),
        ]);

        await runTests();

        console.log(`All ${passed} delivery tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === testDatabaseName &&
                testDatabaseName.startsWith("f6receipt_")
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
    console.error("Delivery tests failed:", {
        name: error.name,
        code: error.code,
        codeName: error.codeName,
        message: error.message,
    });

    process.exitCode = 1;
});