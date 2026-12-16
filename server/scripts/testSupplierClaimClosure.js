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

const {
    closeSupplierClaim,
} = require("../src/services/supplierClaimClosureService");

const databaseName =
    `f11close_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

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

const actionData = (fixture, extra = {}) => ({
    claimId: fixture.claim._id.toString(),
    recordedBy: managerId.toString(),
    note: "Sample final outcome; unreturned defective items remain unusable.",
    operationKey: crypto.randomUUID(),
    ...extra,
});

const settlementData = (fixture, extra = {}) =>
    actionData(fixture, {
        quantity: 2,
        externalReference: `SAMPLE-${crypto.randomUUID()}`,
        occurredAt: new Date().toISOString(),
        ...extra,
    });

const createFixture = async ({
    resolution = "REPLACEMENT",
    decision = "APPROVED",
    returnRequired = false,
} = {}) => {
    const part = await Part.create({
        partCode: `CLOSE-${crypto.randomUUID()}`,
        name: "Temporary closure test part",
        description: "Isolated closure test.",
        compatibleModels: ["Test phone"],
        unitCost: 100,
        reorderLevel: 1,
        availableQuantity: 0,
    });

    const order = await PurchaseOrder.create({
        part: part._id,
        createdBy: officerId,
        orderedQuantity: 2,
        approvalStatus: "APPROVED",
        emailStatus: "SENT",
        emailAcceptedAt: new Date(),
        selectedOffer: {
            source: "DEMO",
            reference: `CLOSE-${crypto.randomUUID()}`,
            supplierName: "Temporary closure supplier",
            specification: "Test part",
            offeredQuantity: 2,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Sample supplier warranty",
        },
    });

    // Simulated email acceptance; no email is sent.
    const { receipt } = await recordPurchaseReceipt({
        orderId: order._id.toString(),
        recordedBy: officerId.toString(),
        acceptedQuantity: 2,
        reason: "Accept two sample items.",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
    });

    const claim = await createSupplierClaim({
        receiptId: receipt._id.toString(),
        origin: "ACCEPTED_STOCK",
        quantity: 2,
        defectDescription: "Both sample parts later failed inspection.",
        evidenceNote: "Recorded sample inspection confirms both defects.",
        requestedResolution: resolution,
        createdBy: officerId.toString(),
        operationKey: crypto.randomUUID(),
    });

    const fixture = { part, order, receipt, claim };

    if (decision !== null) {
        await submitSupplierClaim(actionData(fixture));

        await recordSupplierClaimResponse(
            actionData(fixture, {
                note: "Sample supplier response for closure testing.",
            })
        );

        await decideSupplierClaim(
            actionData(fixture, {
                decision,
                ...(decision === "APPROVED"
                    ? {
                        approvedResolution: resolution,
                        returnRequired,
                    }
                    : {}),
            })
        );
    }

    return fixture;
};

const stateOf = async (fixture) => {
    const part = await Part.findById(fixture.part._id);
    const order = await PurchaseOrder.findById(fixture.order._id);
    const claim = await SupplierClaim.findById(fixture.claim._id);

    return {
        stock: part.availableQuantity,
        accepted: order.acceptedQuantity,
        cancelled: order.cancelledQuantity,
        status: claim.status,
        version: claim.operationVersion,
        returned: claim.returnedQuantity,
        replaced: claim.replacementQuantity,
        credited: claim.creditedQuantity,
        amount: claim.creditAmountMinor,
        closureNote: claim.closureNote,
        closedBy: claim.closedBy?.toString() || null,
        closedAt: claim.closedAt?.toISOString() || null,
        events: await SupplierClaimEvent.countDocuments({
            claim: claim._id,
        }),
        settlements: await Settlement.countDocuments({
            claim: claim._id,
        }),
        movements: await StockMovement.countDocuments({
            part: part._id,
        }),
    };
};

const prepareReplaced = async () => {
    const fixture = await createFixture();

    await recordSupplierClaimReplacement(settlementData(fixture));

    return fixture;
};

const runTests = async () => {
    await test("Open and submitted claims cannot bypass a decision.", async () => {
        const fixture = await createFixture({ decision: null });

        let before = await stateOf(fixture);

        await assert.rejects(
            closeSupplierClaim(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);

        await submitSupplierClaim(actionData(fixture));
        before = await stateOf(fixture);

        await assert.rejects(
            closeSupplierClaim(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("An approved claim cannot close before full settlement.", async () => {
        const fixture = await createFixture();

        await recordSupplierClaimReplacement(
            settlementData(fixture, { quantity: 1 })
        );

        const before = await stateOf(fixture);

        await assert.rejects(
            closeSupplierClaim(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("A fully replaced claim closes with actor, time and history.", async () => {
        const fixture = await prepareReplaced();
        const before = await stateOf(fixture);

        const { claim, event } = await closeSupplierClaim(
            actionData(fixture)
        );

        assert.equal(claim.status, "CLOSED");
        assert.equal(claim.closedBy.toString(), managerId.toString());
        assert.ok(claim.closedAt);
        assert.ok(claim.closureNote);
        assert.equal(event.type, "CLOSED");
        assert.equal(event.previousStatus, "APPROVED");
        assert.equal(event.nextStatus, "CLOSED");
        assert.equal(event.note, claim.closureNote);

        const after = await stateOf(fixture);

        assert.equal(after.stock, before.stock);
        assert.equal(after.accepted, before.accepted);
        assert.equal(after.cancelled, before.cancelled);
        assert.equal(after.movements, before.movements);
        assert.equal(after.settlements, before.settlements);
        assert.equal(after.events, before.events + 1);
    });

    await test("A fully credited claim closes without changing stock.", async () => {
        const fixture = await createFixture({
            resolution: "CREDIT",
        });

        await recordSupplierClaimCredit(
            settlementData(fixture, {
                amountMinor: 20000,
            })
        );

        const before = await stateOf(fixture);

        await closeSupplierClaim(actionData(fixture));

        const after = await stateOf(fixture);

        assert.equal(after.status, "CLOSED");
        assert.equal(after.credited, 2);
        assert.equal(after.amount, 20000);
        assert.equal(after.stock, before.stock);
        assert.equal(after.movements, before.movements);
    });

    await test("Required returns and replacements must be completed before closure.", async () => {
        const fixture = await createFixture({
            returnRequired: true,
        });

        await recordSupplierClaimReturn(
            settlementData(fixture, { quantity: 1 })
        );

        await recordSupplierClaimReplacement(
            settlementData(fixture, { quantity: 1 })
        );

        const before = await stateOf(fixture);

        await assert.rejects(
            closeSupplierClaim(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);

        await recordSupplierClaimReturn(
            settlementData(fixture, { quantity: 1 })
        );

        await recordSupplierClaimReplacement(
            settlementData(fixture, { quantity: 1 })
        );

        await closeSupplierClaim(actionData(fixture));

        const after = await stateOf(fixture);

        assert.equal(after.status, "CLOSED");
        assert.equal(after.returned, 2);
        assert.equal(after.replaced, 2);
        assert.equal(after.stock, 2);
    });

    await test("A rejected claim closes with its rejection preserved in history.", async () => {
        const fixture = await createFixture({
            decision: "REJECTED",
        });

        const before = await stateOf(fixture);

        const { event } = await closeSupplierClaim(
            actionData(fixture, {
                note: "Sample rejection finalised; defective items retained separately for disposal.",
            })
        );

        const after = await stateOf(fixture);

        assert.equal(after.status, "CLOSED");
        assert.equal(event.previousStatus, "REJECTED");
        assert.equal(after.stock, 0);
        assert.equal(after.stock, before.stock);
        assert.equal(after.movements, before.movements);
        assert.equal(after.settlements, 0);

        const decision = await SupplierClaimEvent.findOne({
            claim: fixture.claim._id,
            type: "DECISION",
        });

        assert.equal(decision.nextStatus, "REJECTED");
    });

    await test("Closure rejects counters that do not match settlement history.", async () => {
        const fixture = await createFixture();

        // Deliberately simulate inconsistent stored summary data.
        await SupplierClaim.updateOne(
            { _id: fixture.claim._id },
            { $set: { replacementQuantity: 2 } }
        );

        const before = await stateOf(fixture);

        await assert.rejects(
            closeSupplierClaim(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("A closed claim rejects later actions and settlements.", async () => {
        const fixture = await prepareReplaced();

        await closeSupplierClaim(actionData(fixture));

        const before = await stateOf(fixture);

        const actions = [
            () => submitSupplierClaim(actionData(fixture)),
            () => recordSupplierClaimResponse(actionData(fixture)),
            () => decideSupplierClaim(
                actionData(fixture, {
                    decision: "REJECTED",
                })
            ),
            () => recordSupplierClaimReturn(settlementData(fixture)),
            () => recordSupplierClaimReplacement(settlementData(fixture)),
            () => recordSupplierClaimCredit(
                settlementData(fixture, { amountMinor: 10000 })
            ),
            () => closeSupplierClaim(actionData(fixture)),
        ];

        for (const action of actions) {
            await assert.rejects(action(), expectStatus(409));
        }

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("Simultaneous closures create one final audit event.", async () => {
        const fixture = await prepareReplaced();

        const results = await Promise.allSettled([
            closeSupplierClaim(actionData(fixture)),
            closeSupplierClaim(actionData(fixture)),
        ]);

        assert.equal(
            results.filter((result) => result.status === "fulfilled").length,
            1
        );

        const rejected = results.find(
            (result) => result.status === "rejected"
        );

        assert.ok(rejected);
        assert.equal(rejected.reason.statusCode, 409);

        assert.equal(
            await SupplierClaimEvent.countDocuments({
                claim: fixture.claim._id,
                type: "CLOSED",
            }),
            1
        );

        assert.equal((await stateOf(fixture)).status, "CLOSED");
    });

    await test("A closure history failure rolls back the final status.", async () => {
        const fixture = await prepareReplaced();
        const before = await stateOf(fixture);
        const originalCreate = SupplierClaimEvent.create;

        try {
            SupplierClaimEvent.create = async () => {
                throw new Error("Forced isolated closure history failure");
            };

            await assert.rejects(
                closeSupplierClaim(actionData(fixture)),
                /Forced isolated closure history failure/
            );
        } finally {
            SupplierClaimEvent.create = originalCreate;
        }

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("Invalid closure inputs leave the claim unchanged.", async () => {
        const fixture = await prepareReplaced();
        const before = await stateOf(fixture);

        const cases = [
            [{ claimId: "invalid" }, 400],
            [{ recordedBy: "invalid" }, 401],
            [{ note: "   " }, 400],
            [{ note: "x".repeat(2001) }, 400],
            [{ operationKey: "   " }, 400],
            [
                {
                    claimId: new mongoose.Types.ObjectId().toString(),
                },
                404,
            ],
        ];

        for (const [extra, statusCode] of cases) {
            await assert.rejects(
                closeSupplierClaim(actionData(fixture, extra)),
                expectStatus(statusCode)
            );
        }

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("A repeated closure key cannot close a different claim.", async () => {
        const first = await prepareReplaced();
        const second = await prepareReplaced();
        const operationKey = crypto.randomUUID();

        await closeSupplierClaim(actionData(first, { operationKey }));

        const before = await stateOf(second);

        await assert.rejects(
            closeSupplierClaim(actionData(second, { operationKey })),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(second), before);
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

        console.log(`All ${passed} supplier claim closure tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === databaseName &&
                databaseName.startsWith("f11close_")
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
        "Supplier claim closure tests failed:",
        error.name === "AssertionError"
            ? error.message
            : `${error.name}. Check the test code and database access.`
    );

    process.exitCode = 1;
});