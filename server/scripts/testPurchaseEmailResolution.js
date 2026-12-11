const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const PurchaseOrder = require("../src/models/PurchaseOrder");
const PurchaseEmailAttempt = require("../src/models/PurchaseEmailAttempt");
const {
    resolvePurchaseEmail,
} = require("../src/services/purchaseEmailResolutionService");

const testDatabaseName =
    `f6test_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

const reviewerId = new mongoose.Types.ObjectId();

const createFixture = async (status, ageMinutes = 0) => {
    const order = await PurchaseOrder.create({
        part: new mongoose.Types.ObjectId(),
        createdBy: new mongoose.Types.ObjectId(),
        orderedQuantity: 5,
        approvalStatus: "APPROVED",
        emailStatus: status,
        selectedOffer: {
            source: "DEMO",
            reference: `TEST-${crypto.randomUUID()}`,
            supplierName: "Temporary test supplier",
            specification: "Email recovery test only",
            offeredQuantity: 5,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Test only",
        },
    });

    const attempt = await PurchaseEmailAttempt.create({
        purchaseOrder: order._id,
        requestedBy: order.createdBy,
        operationKey: crypto.randomUUID(),
        recipient: "recipient@example.test",
        sender: "sender@example.test",
        status,
        message: "Original uncertain result",
        providerMessageId: "test-provider-reference",
        createdAt: new Date(Date.now() - ageMinutes * 60000),
    });

    return { order, attempt };
};

const resolveFixture = (fixture, outcome, extra = {}) =>
    resolvePurchaseEmail({
        orderId: fixture.order._id.toString(),
        attemptId: fixture.attempt._id.toString(),
        resolvedBy: reviewerId.toString(),
        outcome,
        resolutionNote: "Simulated evidence for an isolated automated test.",
        ...extra,
    });

const expectStatus = (statusCode) => (error) => {
    assert.equal(error.statusCode, statusCode);
    return true;
};

const runTests = async () => {
    const failed = await createFixture("UNKNOWN");

    await resolveFixture(failed, "FAILED");

    const failedOrder = await PurchaseOrder.findById(failed.order._id);
    const failedAttempt = await PurchaseEmailAttempt.findById(
        failed.attempt._id
    );

    assert.equal(failedOrder.emailStatus, "FAILED");
    assert.equal(failedOrder.emailAcceptedAt, null);
    assert.equal(failedOrder.acceptedQuantity, 0);
    assert.equal(failedOrder.cancelledQuantity, 0);
    assert.equal(failedAttempt.status, "UNKNOWN");
    assert.equal(failedAttempt.resolvedAs, "FAILED");
    assert.equal(failedAttempt.resolvedBy.toString(), reviewerId.toString());
    assert.equal(failedAttempt.message, "Original uncertain result");
    assert.equal(
        failedAttempt.providerMessageId,
        "test-provider-reference"
    );
    assert.ok(failedAttempt.resolvedAt);

    console.log("PASS: failed resolution preserves evidence and quantities.");

    await assert.rejects(
        resolveFixture(failed, "SENT"),
        expectStatus(409)
    );

    console.log("PASS: a resolved attempt cannot be resolved again.");

    const sent = await createFixture("UNKNOWN");

    await resolveFixture(sent, "SENT");

    const sentOrder = await PurchaseOrder.findById(sent.order._id);
    const sentAttempt = await PurchaseEmailAttempt.findById(sent.attempt._id);

    assert.equal(sentOrder.emailStatus, "SENT");
    assert.ok(sentOrder.emailAcceptedAt);
    assert.equal(sentOrder.acceptedQuantity, 0);
    assert.equal(sentAttempt.status, "UNKNOWN");
    assert.equal(sentAttempt.resolvedAs, "SENT");

    console.log("PASS: confirmed acceptance updates order and audit record.");

    const active = await createFixture("SENDING");

    await assert.rejects(
        resolveFixture(active, "FAILED"),
        expectStatus(409)
    );

    assert.equal(
        (await PurchaseOrder.findById(active.order._id)).emailStatus,
        "SENDING"
    );

    assert.equal(
        (await PurchaseEmailAttempt.findById(active.attempt._id)).resolvedAs,
        ""
    );

    console.log("PASS: a recent active send is protected.");

    const stale = await createFixture("SENDING", 6);

    await resolveFixture(stale, "FAILED");

    const staleAttempt = await PurchaseEmailAttempt.findById(
        stale.attempt._id
    );

    assert.equal(staleAttempt.status, "UNKNOWN");
    assert.equal(staleAttempt.resolvedAs, "FAILED");

    // Verifies the old SENDING index no longer blocks a future attempt.
    // This creates a database record only; it does not call an email API.
    await PurchaseEmailAttempt.create({
        purchaseOrder: stale.order._id,
        requestedBy: stale.order.createdBy,
        operationKey: crypto.randomUUID(),
        recipient: "recipient@example.test",
        sender: "sender@example.test",
        status: "SENDING",
    });

    console.log("PASS: stale recovery releases the active-attempt index.");

    const older = await createFixture("UNKNOWN");

    await PurchaseEmailAttempt.create({
        purchaseOrder: older.order._id,
        requestedBy: older.order.createdBy,
        operationKey: crypto.randomUUID(),
        recipient: "recipient@example.test",
        sender: "sender@example.test",
        status: "UNKNOWN",
        createdAt: new Date(Date.now() + 1000),
    });

    await assert.rejects(
        resolveFixture(older, "FAILED"),
        expectStatus(409)
    );

    console.log("PASS: an older attempt cannot override a newer one.");

    await assert.rejects(
        resolveFixture(active, "FAILED", {
            attemptId: sent.attempt._id.toString(),
        }),
        expectStatus(404)
    );

    console.log("PASS: an attempt must belong to the specified order.");

    await assert.rejects(
        resolveFixture(active, "FAILED", {
            resolutionNote: "   ",
        }),
        expectStatus(400)
    );

    console.log("PASS: evidence notes are required.");

    const concurrent = await createFixture("UNKNOWN");

    const results = await Promise.allSettled([
        resolveFixture(concurrent, "SENT"),
        resolveFixture(concurrent, "FAILED"),
    ]);

    assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
    );

    const rejected = results.find(
        (result) => result.status === "rejected"
    );

    assert.equal(rejected.reason.statusCode, 409);

    const finalOrder = await PurchaseOrder.findById(concurrent.order._id);
    const finalAttempt = await PurchaseEmailAttempt.findById(
        concurrent.attempt._id
    );

    assert.equal(finalOrder.emailStatus, finalAttempt.resolvedAs);
    assert.equal(finalOrder.operationVersion, 1);

    console.log("PASS: concurrent resolutions produce one consistent outcome.");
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
            PurchaseOrder.init(),
            PurchaseEmailAttempt.init(),
        ]);

        await runTests();

        console.log("All 9 email recovery tests passed.");
    } finally {
        try {
            // Delete only this run's randomly named temporary database.
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === testDatabaseName &&
                testDatabaseName.startsWith("f6test_")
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
    console.error("Email recovery tests failed:", {
        name: error.name,
        code: error.code,
        codeName: error.codeName,
        message: error.message,
    });

    process.exitCode = 1;
});