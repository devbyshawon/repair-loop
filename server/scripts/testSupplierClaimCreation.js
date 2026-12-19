const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const Part = require("../src/models/Part");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const PurchaseReceipt = require("../src/models/PurchaseReceipt");
const StockMovement = require("../src/models/StockMovement");
const SupplierClaim = require("../src/models/SupplierClaim");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const {
    recordStockMovement,
} = require("../src/services/stockService");

const {
    createSupplierClaim,
} = require("../src/services/supplierClaimService");

const databaseName =
    `f11test_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

const officerId = new mongoose.Types.ObjectId();
let passed = 0;

const test = async (name, run) => {
    await run();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const expectStatus = (statusCode) => (error) => {
    assert.equal(error.statusCode, statusCode);
    return true;
};

const createFixture = async () => {
    const part = await Part.create({
        partCode: `F11-${crypto.randomUUID()}`,
        name: "Temporary claim test screen",
        description: "Isolated supplier claim test only.",
        compatibleModels: ["Test phone"],
        unitCost: 100,
        reorderLevel: 2,
        availableQuantity: 0,
    });

    const order = await PurchaseOrder.create({
        part: part._id,
        createdBy: officerId,
        orderedQuantity: 5,
        approvalStatus: "APPROVED",
        emailStatus: "SENT",
        emailAcceptedAt: new Date(),
        selectedOffer: {
            source: "DEMO",
            reference: `F11-${crypto.randomUUID()}`,
            supplierName: "Temporary test supplier",
            specification: "Test replacement screen",
            offeredQuantity: 5,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Six-month sample supplier warranty",
        },
    });

    // Provider acceptance above is simulated. No email is sent.
    const result = await recordPurchaseReceipt({
        orderId: order._id.toString(),
        recordedBy: officerId.toString(),
        acceptedQuantity: 3,
        damagedQuantity: 2,
        incorrectQuantity: 0,
        shortageQuantity: 0,
        reason: "Three accepted and two damaged test items.",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
    });

    return { part, order, receipt: result.receipt };
};

const createClaim = (fixture, extra = {}) =>
    createSupplierClaim({
        receiptId: fixture.receipt._id.toString(),
        origin: "ACCEPTED_STOCK",
        quantity: 1,
        defectDescription: "Screen fails the recorded inspection.",
        evidenceNote: "Sample inspection: screen remains blank on power-up.",
        requestedResolution: "REPLACEMENT",
        createdBy: officerId.toString(),
        operationKey: crypto.randomUUID(),
        ...extra,
    });

const stockOf = async (fixture) => {
    const part = await Part.findById(fixture.part._id);
    return part.availableQuantity;
};

const claimsFor = (fixture) =>
    SupplierClaim.find({
        purchaseReceipt: fixture.receipt._id,
    });

const stateOf = async (fixture) => {
    const order = await PurchaseOrder.findById(fixture.order._id);

    return {
        stock: await stockOf(fixture),
        claims: await SupplierClaim.countDocuments({
            purchaseReceipt: fixture.receipt._id,
        }),
        movements: await StockMovement.countDocuments({
            part: fixture.part._id,
        }),
        version: order.operationVersion,
    };
};

const runTests = async () => {
    await test(
        "Accepted defective items leave usable stock and retain purchase evidence.",
        async () => {
            const fixture = await createFixture();
            const claim = await createClaim(fixture);

            assert.equal(await stockOf(fixture), 2);
            assert.equal(claim.status, "OPEN");
            assert.equal(claim.supplierName, "Temporary test supplier");
            assert.equal(claim.unitCostMinor, 10000);
            assert.equal(
                claim.warrantyTerms,
                "Six-month sample supplier warranty"
            );
            assert.equal(
                claim.purchaseReceipt.toString(),
                fixture.receipt._id.toString()
            );

            const movement = await StockMovement.findById(
                claim.quarantineMovement
            );

            assert.ok(movement);
            assert.equal(movement.type, "DAMAGE");
            assert.equal(movement.quantity, 1);
            assert.equal(movement.balanceAfter, 2);
            assert.equal(movement.reference, claim._id.toString());

            const receipt = await PurchaseReceipt.findById(
                fixture.receipt._id
            );
            const order = await PurchaseOrder.findById(
                fixture.order._id
            );

            assert.equal(receipt.acceptedQuantity, 3);
            assert.equal(receipt.damagedQuantity, 2);
            assert.equal(order.acceptedQuantity, 3);
            assert.equal(order.cancelledQuantity, 0);
        }
    );

    await test(
        "Items damaged on arrival do not reduce usable stock again.",
        async () => {
            const fixture = await createFixture();
            const before = await stateOf(fixture);

            const claim = await createClaim(fixture, {
                origin: "DAMAGED_ON_ARRIVAL",
                quantity: 2,
                requestedResolution: "CREDIT",
            });

            assert.equal(await stockOf(fixture), 3);
            assert.equal(claim.quarantineMovement, null);
            assert.equal(claim.requestedResolution, "CREDIT");
            assert.equal(
                await StockMovement.countDocuments({
                    part: fixture.part._id,
                }),
                before.movements
            );
        }
    );

    await test(
        "A repeated operation key cannot remove stock twice.",
        async () => {
            const fixture = await createFixture();
            const operationKey = crypto.randomUUID();

            await createClaim(fixture, { operationKey });
            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture, { operationKey }),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
        }
    );

    await test(
        "Separate submissions cannot exceed the receipt's accepted quantity.",
        async () => {
            const fixture = await createFixture();

            await createClaim(fixture, { quantity: 2 });
            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture, { quantity: 2 }),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
            assert.equal(await stockOf(fixture), 1);
        }
    );

    await test(
        "Accepted and arrival-damaged quantities have separate claim limits.",
        async () => {
            const fixture = await createFixture();

            await createClaim(fixture, { quantity: 3 });
            await createClaim(fixture, {
                origin: "DAMAGED_ON_ARRIVAL",
                quantity: 2,
            });

            assert.equal(await stockOf(fixture), 0);
            assert.equal((await claimsFor(fixture)).length, 2);

            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture, {
                    origin: "DAMAGED_ON_ARRIVAL",
                }),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
        }
    );

    await test(
        "Insufficient usable stock rejects the claim without partial changes.",
        async () => {
            const fixture = await createFixture();

            await recordStockMovement({
                partId: fixture.part._id.toString(),
                type: "DAMAGE",
                quantity: 3,
                reason: "Separate test stock reduction.",
                recordedBy: officerId.toString(),
                operationKey: crypto.randomUUID(),
            });

            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
        }
    );

    await test(
        "Invalid inputs and missing receipts leave records unchanged.",
        async () => {
            const fixture = await createFixture();
            const before = await stateOf(fixture);

            const cases = [
                [{ receiptId: "invalid" }, 400],
                [{ createdBy: "invalid" }, 401],
                [{ origin: "OTHER" }, 400],
                [{ quantity: 0 }, 400],
                [{ quantity: -1 }, 400],
                [{ quantity: 1.5 }, 400],
                [{ defectDescription: "   " }, 400],
                [{ evidenceNote: "   " }, 400],
                [{ requestedResolution: "OTHER" }, 400],
                [{ operationKey: "   " }, 400],
                [
                    {
                        receiptId:
                            new mongoose.Types.ObjectId().toString(),
                    },
                    404,
                ],
            ];

            for (const [extra, statusCode] of cases) {
                await assert.rejects(
                    createClaim(fixture, extra),
                    expectStatus(statusCode)
                );
            }

            assert.deepEqual(await stateOf(fixture), before);
        }
    );

    await test(
        "An ineligible purchase order cannot support a claim.",
        async () => {
            const fixture = await createFixture();

            // Deliberately simulate inconsistent historical data.
            await PurchaseOrder.updateOne(
                { _id: fixture.order._id },
                { $set: { approvalStatus: "REJECTED" } }
            );

            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
        }
    );

    await test(
        "Simultaneous accepted-stock claims cannot exceed receipt quantities.",
        async () => {
            const fixture = await createFixture();

            const results = await Promise.allSettled([
                createClaim(fixture, { quantity: 2 }),
                createClaim(fixture, { quantity: 2 }),
            ]);

            assert.equal(
                results.filter((result) => result.status === "fulfilled")
                    .length,
                1
            );

            const rejected = results.find(
                (result) => result.status === "rejected"
            );

            assert.ok(rejected);
            assert.equal(rejected.reason.statusCode, 409);
            assert.equal(await stockOf(fixture), 1);

            const claims = await claimsFor(fixture);
            assert.equal(claims.length, 1);
            assert.equal(claims[0].quantity, 2);
        }
    );

    await test(
        "Simultaneous arrival-damage claims cannot reuse the same allowance.",
        async () => {
            const fixture = await createFixture();

            const results = await Promise.allSettled([
                createClaim(fixture, {
                    origin: "DAMAGED_ON_ARRIVAL",
                    quantity: 2,
                }),
                createClaim(fixture, {
                    origin: "DAMAGED_ON_ARRIVAL",
                    quantity: 2,
                }),
            ]);

            assert.equal(
                results.filter((result) => result.status === "fulfilled")
                    .length,
                1
            );

            const rejected = results.find(
                (result) => result.status === "rejected"
            );

            assert.ok(rejected);
            assert.equal(rejected.reason.statusCode, 409);
            assert.equal(await stockOf(fixture), 3);
            assert.equal((await claimsFor(fixture)).length, 1);
        }
    );

    await test(
        "A stock audit failure rolls back the claim and stock change.",
        async () => {
            const fixture = await createFixture();
            const operationKey = crypto.randomUUID();

            // Force an audit-key collision after the service updates stock.
            await StockMovement.create({
                part: fixture.part._id,
                type: "DAMAGE",
                quantity: 1,
                balanceAfter: 3,
                reason: "Deliberate isolated audit collision.",
                recordedBy: officerId,
                operationKey: `supplier-claim:${operationKey}`,
            });

            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture, { operationKey }),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
        }
    );

    await test(
        "Changing claim status does not make original items claimable again.",
        async () => {
            const fixture = await createFixture();

            const claim = await createClaim(fixture, {
                origin: "DAMAGED_ON_ARRIVAL",
                quantity: 2,
            });

            // Simulate a later decision; workflow services come next.
            await SupplierClaim.updateOne(
                { _id: claim._id },
                { $set: { status: "REJECTED" } }
            );

            const before = await stateOf(fixture);

            await assert.rejects(
                createClaim(fixture, {
                    origin: "DAMAGED_ON_ARRIVAL",
                }),
                expectStatus(409)
            );

            assert.deepEqual(await stateOf(fixture), before);
        }
    );
};

const main = async () => {
    if (process.env.NODE_ENV !== "development") {
        throw new Error("Run this test only in development.");
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing.");
    }

    assert.ok(Buffer.byteLength(databaseName, "utf8") < 38);

    try {
        await mongoose.connect(process.env.MONGO_URI, {
            dbName: databaseName,
            serverSelectionTimeoutMS: 15000,
        });

        assert.equal(mongoose.connection.name, databaseName);

        await Promise.all([
            Part.init(),
            PurchaseOrder.init(),
            PurchaseReceipt.init(),
            StockMovement.init(),
            SupplierClaim.init(),
        ]);

        await runTests();

        console.log(`All ${passed} supplier claim creation tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === databaseName &&
                databaseName.startsWith("f11test_")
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
    console.error(
        "Supplier claim creation tests failed:",
        error.name === "AssertionError"
            ? error.message
            : `${error.name}. Check the test code and database access.`
    );

    process.exitCode = 1;
});