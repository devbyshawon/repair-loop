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
const SupplierClaimEvent = require("../src/models/SupplierClaimEvent");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const {
    createSupplierClaim,
    submitSupplierClaim,
    recordSupplierClaimResponse,
    decideSupplierClaim,
} = require("../src/services/supplierClaimService");

const databaseName =
    `f11flow_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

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

const createFixture = async () => {
    const part = await Part.create({
        partCode: `FLOW-${crypto.randomUUID()}`,
        name: "Temporary claim workflow part",
        description: "Isolated workflow test.",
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
            reference: `FLOW-${crypto.randomUUID()}`,
            supplierName: "Temporary workflow supplier",
            specification: "Test part",
            offeredQuantity: 2,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Sample supplier warranty",
        },
    });

    // Simulated provider acceptance; no email is sent.
    const { receipt } = await recordPurchaseReceipt({
        orderId: order._id.toString(),
        recordedBy: officerId.toString(),
        acceptedQuantity: 0,
        damagedQuantity: 2,
        incorrectQuantity: 0,
        shortageQuantity: 0,
        reason: "Two damaged sample items.",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
    });

    const claim = await createSupplierClaim({
        receiptId: receipt._id.toString(),
        origin: "DAMAGED_ON_ARRIVAL",
        quantity: 2,
        defectDescription: "Both test parts failed inspection.",
        evidenceNote: "Sample inspection notes confirm visible defects.",
        requestedResolution: "REPLACEMENT",
        createdBy: officerId.toString(),
        operationKey: crypto.randomUUID(),
    });

    return { part, order, receipt, claim };
};

const actionData = (fixture, extra = {}) => ({
    claimId: fixture.claim._id.toString(),
    recordedBy: officerId.toString(),
    note: "Isolated automated workflow test.",
    operationKey: crypto.randomUUID(),
    ...extra,
});

const approveData = (fixture, extra = {}) =>
    actionData(fixture, {
        recordedBy: managerId.toString(),
        decision: "APPROVED",
        approvedResolution: "REPLACEMENT",
        returnRequired: true,
        ...extra,
    });

const eventsFor = (fixture) =>
    SupplierClaimEvent.find({ claim: fixture.claim._id })
        .sort({ createdAt: 1, _id: 1 });

const stateOf = async (fixture) => {
    const claim = await SupplierClaim.findById(fixture.claim._id).lean();

    return {
        status: claim.status,
        version: claim.operationVersion,
        supplierResponse: claim.supplierResponse,
        approvedResolution: claim.approvedResolution,
        returnRequired: claim.returnRequired,
        submittedAt: claim.submittedAt?.toISOString() || null,
        decidedAt: claim.decidedAt?.toISOString() || null,
        eventCount: await SupplierClaimEvent.countDocuments({
            claim: claim._id,
        }),
    };
};

const prepareSubmitted = async () => {
    const fixture = await createFixture();
    await submitSupplierClaim(actionData(fixture));
    return fixture;
};

const prepareResponded = async () => {
    const fixture = await prepareSubmitted();

    await recordSupplierClaimResponse(
        actionData(fixture, {
            note: "Sample supplier agrees to consider the claim.",
        })
    );

    return fixture;
};

const runTests = async () => {
    await test("Submission records its actor, time and history.", async () => {
        const fixture = await createFixture();

        const { claim, event } = await submitSupplierClaim(
            actionData(fixture)
        );

        assert.equal(claim.status, "SUBMITTED");
        assert.equal(claim.submittedBy.toString(), officerId.toString());
        assert.ok(claim.submittedAt);
        assert.equal(claim.operationVersion, 1);
        assert.equal(event.type, "SUBMITTED");
        assert.equal(event.previousStatus, "OPEN");
        assert.equal(event.nextStatus, "SUBMITTED");
        assert.equal(event.claim.toString(), claim._id.toString());
    });

    await test("A response requires a submitted claim.", async () => {
        const fixture = await createFixture();
        const before = await stateOf(fixture);

        await assert.rejects(
            recordSupplierClaimResponse(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("Response updates preserve all previous responses.", async () => {
        const fixture = await prepareSubmitted();

        await recordSupplierClaimResponse(
            actionData(fixture, { note: "First sample response." })
        );

        await recordSupplierClaimResponse(
            actionData(fixture, { note: "Second sample response." })
        );

        const claim = await SupplierClaim.findById(fixture.claim._id);
        const events = await eventsFor(fixture);

        assert.equal(claim.status, "SUBMITTED");
        assert.equal(claim.supplierResponse, "Second sample response.");
        assert.equal(events.length, 3);
        assert.equal(events[1].note, "First sample response.");
        assert.equal(events[2].note, "Second sample response.");
    });

    await test("A decision cannot bypass submission.", async () => {
        const fixture = await createFixture();
        const before = await stateOf(fixture);

        await assert.rejects(
            decideSupplierClaim(approveData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("A decision requires a recorded supplier response.", async () => {
        const fixture = await prepareSubmitted();
        const before = await stateOf(fixture);

        await assert.rejects(
            decideSupplierClaim(approveData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("Approval retains resolution, return requirement and reviewer.", async () => {
        const fixture = await prepareResponded();

        const { claim, event } = await decideSupplierClaim(
            approveData(fixture)
        );

        assert.equal(claim.status, "APPROVED");
        assert.equal(claim.approvedResolution, "REPLACEMENT");
        assert.equal(claim.returnRequired, true);
        assert.equal(claim.decidedBy.toString(), managerId.toString());
        assert.ok(claim.decidedAt);
        assert.equal(event.type, "DECISION");
        assert.equal(event.previousStatus, "SUBMITTED");
        assert.equal(event.nextStatus, "APPROVED");
        assert.equal(event.approvedResolution, "REPLACEMENT");
        assert.equal(event.returnRequired, true);
    });

    await test("Rejection retains its explanation without approving compensation.", async () => {
        const fixture = await prepareResponded();

        const { claim, event } = await decideSupplierClaim(
            actionData(fixture, {
                recordedBy: managerId.toString(),
                decision: "REJECTED",
                note: "Sample supplier rejected the claim after inspection.",
            })
        );

        assert.equal(claim.status, "REJECTED");
        assert.equal(claim.approvedResolution, "");
        assert.equal(claim.returnRequired, false);
        assert.equal(claim.decisionNote, event.note);
        assert.equal(event.nextStatus, "REJECTED");
    });

    await test("Invalid decisions and inputs leave the claim unchanged.", async () => {
        const fixture = await prepareResponded();
        const before = await stateOf(fixture);

        const cases = [
            [{ decision: "OTHER" }, 400],
            [{ approvedResolution: "OTHER" }, 400],
            [{ returnRequired: "true" }, 400],
            [{ note: "   " }, 400],
            [{ operationKey: "   " }, 400],
            [{ recordedBy: "invalid" }, 401],
            [{ claimId: "invalid" }, 400],
            [
                {
                    decision: "REJECTED",
                    approvedResolution: "CREDIT",
                    returnRequired: false,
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
                decideSupplierClaim(approveData(fixture, extra)),
                expectStatus(statusCode)
            );
        }

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("An action key cannot be reused on another claim.", async () => {
        const first = await createFixture();
        const second = await createFixture();
        const operationKey = crypto.randomUUID();

        await submitSupplierClaim(actionData(first, { operationKey }));

        const before = await stateOf(second);

        await assert.rejects(
            submitSupplierClaim(actionData(second, { operationKey })),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(second), before);
    });

    await test("A decided claim cannot receive another decision or response.", async () => {
        const fixture = await prepareResponded();

        await decideSupplierClaim(approveData(fixture));

        const before = await stateOf(fixture);

        await assert.rejects(
            decideSupplierClaim(approveData(fixture)),
            expectStatus(409)
        );

        await assert.rejects(
            recordSupplierClaimResponse(actionData(fixture)),
            expectStatus(409)
        );

        assert.deepEqual(await stateOf(fixture), before);
    });

    await test("Simultaneous submissions create only one submission event.", async () => {
        const fixture = await createFixture();

        const results = await Promise.allSettled([
            submitSupplierClaim(actionData(fixture)),
            submitSupplierClaim(actionData(fixture)),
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

        const state = await stateOf(fixture);

        assert.equal(state.status, "SUBMITTED");
        assert.equal(state.version, 1);
        assert.equal(state.eventCount, 1);
    });

    await test("Simultaneous decisions produce one consistent audited outcome.", async () => {
        const fixture = await prepareResponded();

        const results = await Promise.allSettled([
            decideSupplierClaim(approveData(fixture)),
            decideSupplierClaim(
                actionData(fixture, {
                    recordedBy: managerId.toString(),
                    decision: "REJECTED",
                })
            ),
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

        const claim = await SupplierClaim.findById(fixture.claim._id);
        const events = await eventsFor(fixture);
        const decisions = events.filter((event) => event.type === "DECISION");

        assert.equal(decisions.length, 1);
        assert.equal(claim.status, decisions[0].nextStatus);
        assert.equal(claim.operationVersion, 3);
        assert.equal(events.length, 3);
    });

    await test("History failure rolls back the status update.", async () => {
        const fixture = await createFixture();
        const before = await stateOf(fixture);
        const originalCreate = SupplierClaimEvent.create;

        try {
            SupplierClaimEvent.create = async () => {
                throw new Error("Forced isolated history failure");
            };

            await assert.rejects(
                submitSupplierClaim(actionData(fixture)),
                /Forced isolated history failure/
            );
        } finally {
            SupplierClaimEvent.create = originalCreate;
        }

        assert.deepEqual(await stateOf(fixture), before);
    });

    // These workflow actions must not receive replacements or alter stock.
    const parts = await Part.find().lean();

    assert.ok(parts.every((part) => part.availableQuantity === 0));
    assert.equal(await StockMovement.countDocuments(), 0);
    console.log("PASS: workflow actions leave inventory unchanged.");
    passed += 1;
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
            SupplierClaimEvent.init(),
        ]);

        await runTests();

        console.log(`All ${passed} supplier claim workflow tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === databaseName &&
                databaseName.startsWith("f11flow_")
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
        "Supplier claim workflow tests failed:",
        error.name === "AssertionError"
            ? error.message
            : `${error.name}. Check the test code and database access.`
    );

    process.exitCode = 1;
});