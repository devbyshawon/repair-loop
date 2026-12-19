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
const PurchaseCancellation = require("../src/models/PurchaseCancellation");
const StockMovement = require("../src/models/StockMovement");
const SupplierClaim = require("../src/models/SupplierClaim");
const SupplierClaimEvent = require("../src/models/SupplierClaimEvent");
const Settlement = require("../src/models/SupplierClaimSettlement");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const {
    cancelOutstandingQuantity,
} = require("../src/services/purchaseCancellationService");

const {
    createSupplierClaim,
    submitSupplierClaim,
    recordSupplierClaimResponse,
    decideSupplierClaim,
} = require("../src/services/supplierClaimService");

const {
    recordSupplierClaimReturn,
    recordSupplierClaimReplacement,
    recordSupplierClaimCredit,
} = require("../src/services/supplierClaimSettlementService");

const databaseName =
    `f11set_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

const officerId = new mongoose.Types.ObjectId();
const managerId = new mongoose.Types.ObjectId();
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

const createFixture = async ({
    origin = "ACCEPTED_STOCK",
    resolution = "REPLACEMENT",
    returnRequired = false,
} = {}) => {
    const part = await Part.create({
        partCode: `SET-${crypto.randomUUID()}`,
        name: "Temporary settlement part",
        description: "Isolated claim settlement test.",
        compatibleModels: ["Test phone"],
        unitCost: 100,
        reorderLevel: 1,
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
            reference: `SET-${crypto.randomUUID()}`,
            supplierName: "Temporary settlement supplier",
            specification: "Test replacement part",
            offeredQuantity: 5,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Sample supplier warranty",
        },
    });

    // Provider acceptance is simulated. No email is sent.
    const { receipt } = await recordPurchaseReceipt({
        orderId: order._id.toString(),
        recordedBy: officerId.toString(),
        acceptedQuantity: 3,
        damagedQuantity: 2,
        incorrectQuantity: 0,
        shortageQuantity: 0,
        reason: "Three accepted and two damaged sample items.",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
    });

    const claim = await createSupplierClaim({
        receiptId: receipt._id.toString(),
        origin,
        quantity: 2,
        defectDescription: "Two sample items failed inspection.",
        evidenceNote: "Recorded sample inspection confirms the defects.",
        requestedResolution: resolution,
        createdBy: officerId.toString(),
        operationKey: crypto.randomUUID(),
    });

    const action = (extra = {}) => ({
        claimId: claim._id.toString(),
        recordedBy: officerId.toString(),
        note: "Isolated sample supplier workflow.",
        operationKey: crypto.randomUUID(),
        ...extra,
    });

    await submitSupplierClaim(action());
    await recordSupplierClaimResponse(action());

    await decideSupplierClaim(
        action({
            recordedBy: managerId.toString(),
            decision: "APPROVED",
            approvedResolution: resolution,
            returnRequired,
        })
    );

    return { part, order, receipt, claim };
};

const settlementData = (fixture, extra = {}) => ({
    claimId: fixture.claim._id.toString(),
    quantity: 1,
    recordedBy: officerId.toString(),
    operationKey: crypto.randomUUID(),
    externalReference: `SAMPLE-${crypto.randomUUID()}`,
    note: "Isolated sample settlement.",
    occurredAt: new Date().toISOString(),
    ...extra,
});

const creditData = (fixture, extra = {}) =>
    settlementData(fixture, {
        recordedBy: managerId.toString(),
        amountMinor: 10000,
        ...extra,
    });

const readState = async (fixture) => {
    const part = await Part.findById(fixture.part._id);
    const order = await PurchaseOrder.findById(fixture.order._id);
    const claim = await SupplierClaim.findById(fixture.claim._id);

    return {
        stock: part.availableQuantity,
        accepted: order.acceptedQuantity,
        cancelled: order.cancelledQuantity,
        orderVersion: order.operationVersion,
        returned: claim.returnedQuantity,
        replaced: claim.replacementQuantity,
        credited: claim.creditedQuantity,
        creditAmount: claim.creditAmountMinor,
        claimVersion: claim.operationVersion,
        settlements: await Settlement.countDocuments({
            claim: claim._id,
        }),
        receipts: await PurchaseReceipt.countDocuments({
            purchaseOrder: order._id,
        }),
        cancellations: await PurchaseCancellation.countDocuments({
            purchaseOrder: order._id,
        }),
        movements: await StockMovement.countDocuments({
            part: part._id,
        }),
    };
};

const expectOneSuccess = (results) => {
    assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
    );

    const rejected = results.find(
        (result) => result.status === "rejected"
    );

    assert.ok(rejected);
    assert.equal(rejected.reason.statusCode, 409);
};

const runTests = async () => {
    await test("Returning defective items does not subtract usable stock again.", async () => {
        const fixture = await createFixture();
        const before = await readState(fixture);

        await recordSupplierClaimReturn(
            settlementData(fixture, { quantity: 2 })
        );

        const after = await readState(fixture);

        assert.equal(after.returned, 2);
        assert.equal(after.stock, before.stock);
        assert.equal(after.movements, before.movements);
        assert.equal(after.accepted, before.accepted);
        assert.equal(after.cancelled, before.cancelled);
    });

    await test("Replacing accepted defective items restores stock without counting the order twice.", async () => {
        const fixture = await createFixture();

        const { settlement } = await recordSupplierClaimReplacement(
            settlementData(fixture, { quantity: 2 })
        );

        const state = await readState(fixture);

        assert.equal(state.stock, 3);
        assert.equal(state.accepted, 3);
        assert.equal(state.replaced, 2);
        assert.equal(state.receipts, 1);
        assert.ok(settlement.stockMovement);
        assert.equal(settlement.purchaseReceipt, null);
    });

    await test("Arrival-damage replacements increase stock and fulfil outstanding order quantity.", async () => {
        const fixture = await createFixture({
            origin: "DAMAGED_ON_ARRIVAL",
        });

        const { settlement } = await recordSupplierClaimReplacement(
            settlementData(fixture, { quantity: 2 })
        );

        const state = await readState(fixture);

        assert.equal(state.stock, 5);
        assert.equal(state.accepted, 5);
        assert.equal(state.replaced, 2);
        assert.equal(state.receipts, 2);
        assert.ok(settlement.purchaseReceipt);

        const receipt = await PurchaseReceipt.findById(
            settlement.purchaseReceipt
        );

        assert.equal(receipt.acceptedQuantity, 2);
        assert.equal(
            receipt.stockMovement.toString(),
            settlement.stockMovement.toString()
        );
    });

    await test("Credit for previously accepted items does not cancel unrelated outstanding quantities.", async () => {
        const fixture = await createFixture({
            resolution: "CREDIT",
        });

        const { settlement } = await recordSupplierClaimCredit(
            creditData(fixture, {
                quantity: 2,
                amountMinor: 20000,
            })
        );

        const state = await readState(fixture);

        assert.equal(state.stock, 1);
        assert.equal(state.accepted, 3);
        assert.equal(state.cancelled, 0);
        assert.equal(state.credited, 2);
        assert.equal(state.creditAmount, 20000);
        assert.equal(settlement.purchaseCancellation, null);
        assert.equal(settlement.stockMovement, null);
    });

    await test("Arrival-damage credit cancels the corresponding outstanding quantity without adding stock.", async () => {
        const fixture = await createFixture({
            origin: "DAMAGED_ON_ARRIVAL",
            resolution: "CREDIT",
        });

        const { settlement } = await recordSupplierClaimCredit(
            creditData(fixture, {
                quantity: 2,
                amountMinor: 20000,
            })
        );

        const state = await readState(fixture);

        assert.equal(state.stock, 3);
        assert.equal(state.accepted, 3);
        assert.equal(state.cancelled, 2);
        assert.equal(state.credited, 2);
        assert.equal(state.creditAmount, 20000);
        assert.ok(settlement.purchaseCancellation);

        const cancellation = await PurchaseCancellation.findById(
            settlement.purchaseCancellation
        );

        assert.equal(cancellation.quantity, 2);
        assert.equal(
            cancellation.cancelledBy.toString(),
            managerId.toString()
        );
    });

    await test("Required returns limit how many items can be settled.", async () => {
        const fixture = await createFixture({
            returnRequired: true,
        });

        const before = await readState(fixture);

        await assert.rejects(
            recordSupplierClaimReplacement(settlementData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);

        await recordSupplierClaimReturn(settlementData(fixture));
        await recordSupplierClaimReplacement(settlementData(fixture));

        const partial = await readState(fixture);

        await assert.rejects(
            recordSupplierClaimReplacement(settlementData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), partial);

        await recordSupplierClaimReturn(settlementData(fixture));
        await recordSupplierClaimReplacement(settlementData(fixture));

        const final = await readState(fixture);

        assert.equal(final.returned, 2);
        assert.equal(final.replaced, 2);
        assert.equal(final.stock, 3);
    });

    await test("Duplicate submissions and excess replacement quantities leave records unchanged.", async () => {
        const fixture = await createFixture();
        const operationKey = crypto.randomUUID();

        await recordSupplierClaimReplacement(
            settlementData(fixture, {
                operationKey,
                quantity: 2,
            })
        );

        const before = await readState(fixture);

        await assert.rejects(
            recordSupplierClaimReplacement(
                settlementData(fixture, { operationKey })
            ),
            expectStatus(409)
        );

        await assert.rejects(
            recordSupplierClaimReplacement(settlementData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);
    });

    await test("A supplier credit reference cannot be recorded twice.", async () => {
        const fixture = await createFixture({
            resolution: "CREDIT",
        });

        const externalReference = "SAMPLE-CREDIT-001";

        await recordSupplierClaimCredit(
            creditData(fixture, { externalReference })
        );

        const before = await readState(fixture);

        await assert.rejects(
            recordSupplierClaimCredit(
                creditData(fixture, { externalReference })
            ),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);
    });

    await test("Invalid quantities, amounts, dates and references leave records unchanged.", async () => {
        const fixture = await createFixture({
            resolution: "CREDIT",
        });

        const before = await readState(fixture);

        const cases = [
            [{ claimId: "invalid" }, 400],
            [{ recordedBy: "invalid" }, 401],
            [{ quantity: 0 }, 400],
            [{ quantity: -1 }, 400],
            [{ quantity: 1.5 }, 400],
            [{ quantity: 3, amountMinor: 30000 }, 409],
            [{ amountMinor: -1 }, 400],
            [{ amountMinor: 1.5 }, 400],
            [{ amountMinor: 10001 }, 400],
            [{ note: "   " }, 400],
            [{ operationKey: "   " }, 400],
            [{ externalReference: "   " }, 400],
            [{ occurredAt: "invalid" }, 400],
            [{ occurredAt: "2000-01-01T00:00:00.000Z" }, 400],
            [
                {
                    occurredAt: new Date(
                        Date.now() + 60000
                    ).toISOString(),
                },
                400,
            ],
            [
                {
                    claimId: new mongoose.Types.ObjectId().toString(),
                },
                404,
            ],
        ];

        for (const [extra, statusCode] of cases) {
            await assert.rejects(
                recordSupplierClaimCredit(creditData(fixture, extra)),
                expectStatus(statusCode)
            );
        }

        assert.deepEqual(await readState(fixture), before);
    });

    await test("Settlement must match the approved resolution.", async () => {
        const fixture = await createFixture();
        const before = await readState(fixture);

        await assert.rejects(
            recordSupplierClaimCredit(creditData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);
    });

    await test("A claim that is not approved cannot receive settlements.", async () => {
        const fixture = await createFixture();

        // Deliberately simulate a rejected claim for the status guard.
        await SupplierClaim.updateOne(
            { _id: fixture.claim._id },
            { $set: { status: "REJECTED" } }
        );

        const before = await readState(fixture);

        await assert.rejects(
            recordSupplierClaimReturn(settlementData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await readState(fixture), before);
    });

    await test("Simultaneous returns cannot exceed the claim quantity.", async () => {
        const fixture = await createFixture();

        const results = await Promise.allSettled([
            recordSupplierClaimReturn(
                settlementData(fixture, { quantity: 2 })
            ),
            recordSupplierClaimReturn(
                settlementData(fixture, { quantity: 2 })
            ),
        ]);

        expectOneSuccess(results);

        const state = await readState(fixture);

        assert.equal(state.returned, 2);
        assert.equal(state.settlements, 1);
        assert.equal(state.stock, 1);
    });

    await test("Simultaneous replacements cannot increase stock twice.", async () => {
        const fixture = await createFixture();

        const results = await Promise.allSettled([
            recordSupplierClaimReplacement(
                settlementData(fixture, { quantity: 2 })
            ),
            recordSupplierClaimReplacement(
                settlementData(fixture, { quantity: 2 })
            ),
        ]);

        expectOneSuccess(results);

        const state = await readState(fixture);

        assert.equal(state.replaced, 2);
        assert.equal(state.settlements, 1);
        assert.equal(state.stock, 3);
        assert.equal(state.accepted, 3);
    });

    await test("A replacement racing an ordinary delivery cannot exceed the purchase order.", async () => {
        const fixture = await createFixture({
            origin: "DAMAGED_ON_ARRIVAL",
        });

        const results = await Promise.allSettled([
            recordSupplierClaimReplacement(
                settlementData(fixture, { quantity: 2 })
            ),
            recordPurchaseReceipt({
                orderId: fixture.order._id.toString(),
                recordedBy: officerId.toString(),
                acceptedQuantity: 2,
                reason: "Concurrent ordinary delivery test.",
                receivedAt: new Date().toISOString(),
                operationKey: crypto.randomUUID(),
            }),
        ]);

        expectOneSuccess(results);

        const state = await readState(fixture);

        assert.equal(state.accepted, 5);
        assert.equal(state.stock, 5);
        assert.equal(state.receipts, 2);
        assert.equal(state.cancelled, 0);
    });

    await test("Supplier credit racing an ordinary cancellation cannot cancel twice.", async () => {
        const fixture = await createFixture({
            origin: "DAMAGED_ON_ARRIVAL",
            resolution: "CREDIT",
        });

        const results = await Promise.allSettled([
            recordSupplierClaimCredit(
                creditData(fixture, {
                    quantity: 2,
                    amountMinor: 20000,
                })
            ),
            cancelOutstandingQuantity({
                orderId: fixture.order._id.toString(),
                quantity: 2,
                reason: "Concurrent ordinary cancellation test.",
                cancelledBy: managerId.toString(),
                operationKey: crypto.randomUUID(),
            }),
        ]);

        expectOneSuccess(results);

        const state = await readState(fixture);

        assert.equal(state.cancelled, 2);
        assert.equal(state.cancellations, 1);
        assert.equal(state.stock, 3);
        assert.equal(state.accepted, 3);
    });

    await test("Failure to save a settlement rolls back stock, receipt, order and claim changes.", async () => {
        const fixture = await createFixture({
            origin: "DAMAGED_ON_ARRIVAL",
        });

        const before = await readState(fixture);
        const originalCreate = Settlement.create;

        try {
            Settlement.create = async () => {
                throw new Error("Forced isolated settlement failure");
            };

            await assert.rejects(
                recordSupplierClaimReplacement(
                    settlementData(fixture, { quantity: 2 })
                ),
                /Forced isolated settlement failure/
            );
        } finally {
            Settlement.create = originalCreate;
        }

        assert.deepEqual(await readState(fixture), before);
    });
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
            PurchaseCancellation.init(),
            StockMovement.init(),
            SupplierClaim.init(),
            SupplierClaimEvent.init(),
            Settlement.init(),
        ]);

        await runTests();

        console.log(`All ${passed} supplier claim settlement tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === databaseName &&
                databaseName.startsWith("f11set_")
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
        "Supplier claim settlement tests failed:",
        error.name === "AssertionError"
            ? error.message
            : `${error.name}. Check the test code and database access.`
    );

    process.exitCode = 1;
});