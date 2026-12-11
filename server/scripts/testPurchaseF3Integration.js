const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const Part = require("../src/models/Part");
const SupplierRequirement = require("../src/models/SupplierRequirement");
const SupplierOffer = require("../src/models/SupplierOffer");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const PurchaseCancellation = require("../src/models/PurchaseCancellation");
const PurchaseReceipt = require("../src/models/PurchaseReceipt");
const StockMovement = require("../src/models/StockMovement");

const {
    createPurchaseOrder,
    reviewPurchaseOrder,
    getOrderTotals,
} = require("../src/services/purchaseOrderService");

const {
    getSelectedPurchaseOffer,
    listSelectedPurchaseOffers,
} = require("../src/services/purchaseOfferService");

const {
    cancelOutstandingQuantity,
} = require("../src/services/purchaseCancellationService");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const testDatabaseName =
    `f3f6_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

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
    selected = true,
    linked = true,
    offeredQuantity = 5,
    unitPrice = 2600,
    deliveryCharge = 100,
} = {}) => {
    const suffix = crypto.randomUUID();

    const part = await Part.create({
        partCode: `F3TEST-${suffix}`,
        name: "Integration test screen",
        description: "Temporary F3 and F6 integration fixture.",
        compatibleModels: ["Integration test phone"],
        unitCost: 2700,
        reorderLevel: 4,
        availableQuantity: 7,
    });

    const requirement = await SupplierRequirement.create({
        partId: linked ? part._id : null,
        partName: part.name,
        deviceModel: "Integration test phone",
        requiredSpecification: "Replacement test screen",
        specificationCode: "TEST-SCREEN",
        requiredQuantity: 3,
    });

    const offer = await SupplierOffer.create({
        requirementId: requirement._id,
        supplierName: "Temporary integration supplier",
        offeredSpecification: "Replacement test screen",
        specificationCode: "TEST-SCREEN",
        offeredQuantity,
        unitPrice,
        deliveryCharge,
        expectedDeliveryDate: new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
        ),
        warrantyTerms: "Six-month test warranty",
    });

    if (selected) {
        requirement.status = "selected";
        requirement.selectedOfferId = offer._id;
        requirement.selectedBy = managerId;
        requirement.selectionReason =
            "Selected only for an isolated integration test.";
        requirement.selectedAt = new Date();

        await requirement.save();
    }

    return {
        part,
        requirement,
        offer,
        reference: `F3-${offer._id}`,
    };
};

const createOrder = (fixture, quantity) =>
    createPurchaseOrder({
        offerReference: fixture.reference,
        orderedQuantity: quantity,
        createdBy: officerId.toString(),
    });

const reviewOrder = (order, decision) =>
    reviewPurchaseOrder({
        orderId: order._id.toString(),
        reviewerId: managerId.toString(),
        decision,
        reviewReason: "Isolated integration test review.",
    });

const findOrders = (fixture) =>
    PurchaseOrder.find({
        "selectedOffer.source": "F3",
        "selectedOffer.reference": fixture.reference,
    });

const expectStock = async (fixture, expected) => {
    const part = await Part.findById(fixture.part._id);
    assert.equal(part.availableQuantity, expected);
};

const runTests = async () => {
    await test(
        "F3 terms and paisa totals are copied without changing stock.",
        async () => {
            const fixture = await createFixture({
                unitPrice: 2600.25,
                deliveryCharge: 100.1,
            });

            const order = await createOrder(fixture, 3);

            assert.equal(order.selectedOffer.source, "F3");
            assert.equal(order.selectedOffer.reference, fixture.reference);
            assert.equal(order.part.toString(), fixture.part._id.toString());
            assert.equal(order.selectedOffer.unitCostMinor, 260025);
            assert.equal(order.selectedOffer.deliveryChargeMinor, 10010);
            assert.equal(getOrderTotals(order).totalMinor, 790085);
            assert.equal(order.approvalStatus, "PENDING");
            assert.equal(order.emailStatus, "NOT_SENT");
            assert.equal(order.acceptedQuantity, 0);
            assert.equal(order.cancelledQuantity, 0);

            await expectStock(fixture, 7);
            assert.equal(await StockMovement.countDocuments(), 0);
        }
    );

    await test("An unselected offer cannot create an order.", async () => {
        const fixture = await createFixture({ selected: false });

        await assert.rejects(
            createOrder(fixture, 1),
            expectStatus(409)
        );

        assert.equal((await findOrders(fixture)).length, 0);
        await expectStock(fixture, 7);
    });

    await test(
        "A selection without an inventory link is unavailable.",
        async () => {
            const fixture = await createFixture({ linked: false });

            const offers = await listSelectedPurchaseOffers();

            assert.equal(
                offers.some((offer) => offer.reference === fixture.reference),
                false
            );

            await assert.rejects(
                createOrder(fixture, 1),
                expectStatus(409)
            );

            assert.equal((await findOrders(fixture)).length, 0);
        }
    );

    await test("An ineligible selected offer is rejected.", async () => {
        const fixture = await createFixture({ offeredQuantity: 2 });

        await assert.rejects(
            createOrder(fixture, 1),
            expectStatus(409)
        );

        assert.equal((await findOrders(fixture)).length, 0);
    });

    await test("Fractional paisa prices are rejected.", async () => {
        const fixture = await createFixture({ unitPrice: 2600.001 });

        await assert.rejects(
            createOrder(fixture, 1),
            expectStatus(409)
        );

        assert.equal((await findOrders(fixture)).length, 0);
    });

    await test(
        "The backend enforces required quantity even when more is offered.",
        async () => {
            const fixture = await createFixture();

            await assert.rejects(
                createOrder(fixture, 4),
                expectStatus(400)
            );

            assert.equal((await findOrders(fixture)).length, 0);

            const requirement = await SupplierRequirement.findById(
                fixture.requirement._id
            );

            assert.equal(requirement.purchaseOrderRevision, 0);
        }
    );

    await test(
        "Partial orders share one allowance and excess submissions roll back.",
        async () => {
            const fixture = await createFixture();

            await createOrder(fixture, 1);
            await createOrder(fixture, 2);

            await assert.rejects(
                createOrder(fixture, 1),
                expectStatus(409)
            );

            const orders = await findOrders(fixture);

            assert.equal(orders.length, 2);
            assert.equal(
                orders.reduce((sum, order) => sum + order.orderedQuantity, 0),
                3
            );

            const requirement = await SupplierRequirement.findById(
                fixture.requirement._id
            );

            assert.equal(requirement.purchaseOrderRevision, 2);
            await expectStock(fixture, 7);
        }
    );

    await test("Rejection releases the order allowance.", async () => {
        const fixture = await createFixture();
        const first = await createOrder(fixture, 3);

        await reviewOrder(first, "REJECTED");

        const replacement = await createOrder(fixture, 3);

        assert.equal(replacement.orderedQuantity, 3);
        assert.equal(replacement.approvalStatus, "PENDING");
        assert.equal((await findOrders(fixture)).length, 2);
        await expectStock(fixture, 7);
    });

    await test(
        "Cancellation releases only the cancelled quantity.",
        async () => {
            const fixture = await createFixture();
            const first = await createOrder(fixture, 3);

            await reviewOrder(first, "APPROVED");

            await cancelOutstandingQuantity({
                orderId: first._id.toString(),
                quantity: 1,
                reason: "Cancel one unit for an isolated integration test.",
                cancelledBy: managerId.toString(),
                operationKey: crypto.randomUUID(),
            });

            await createOrder(fixture, 1);

            await assert.rejects(
                createOrder(fixture, 1),
                expectStatus(409)
            );

            const orders = await findOrders(fixture);

            assert.equal(
                orders.reduce(
                    (sum, order) =>
                        sum + order.orderedQuantity - order.cancelledQuantity,
                    0
                ),
                3
            );

            await expectStock(fixture, 7);
        }
    );

    await test(
        "Accepted deliveries still count toward the requirement.",
        async () => {
            const fixture = await createFixture();
            const order = await createOrder(fixture, 3);

            await reviewOrder(order, "APPROVED");

            // Simulate provider acceptance without sending an email.
            await PurchaseOrder.updateOne(
                { _id: order._id },
                {
                    $set: {
                        emailStatus: "SENT",
                        emailAcceptedAt: new Date(),
                    },
                }
            );

            await recordPurchaseReceipt({
                orderId: order._id.toString(),
                recordedBy: officerId.toString(),
                acceptedQuantity: 3,
                damagedQuantity: 0,
                incorrectQuantity: 0,
                shortageQuantity: 0,
                reason: "Accept three items in an isolated integration test.",
                receivedAt: new Date().toISOString(),
                operationKey: crypto.randomUUID(),
            });

            await expectStock(fixture, 10);

            await assert.rejects(
                createOrder(fixture, 1),
                expectStatus(409)
            );

            assert.equal((await findOrders(fixture)).length, 1);
        }
    );

    await test(
        "Simultaneous orders cannot exceed the shared requirement.",
        async () => {
            const fixture = await createFixture();

            const results = await Promise.allSettled([
                createOrder(fixture, 2),
                createOrder(fixture, 2),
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

            const orders = await findOrders(fixture);

            assert.equal(orders.length, 1);
            assert.equal(orders[0].orderedQuantity, 2);

            const requirement = await SupplierRequirement.findById(
                fixture.requirement._id
            );

            assert.equal(requirement.purchaseOrderRevision, 1);
            await expectStock(fixture, 7);
        }
    );

    await test(
        "Existing orders from before the new protection count toward the limit.",
        async () => {
            const fixture = await createFixture();
            const offer = await getSelectedPurchaseOffer(fixture.reference);

            // Simulate an order saved before purchaseOrderRevision was used.
            await PurchaseOrder.create({
                part: fixture.part._id,
                selectedOffer: {
                    source: offer.source,
                    reference: offer.reference,
                    supplierName: offer.supplierName,
                    specification: offer.specification,
                    offeredQuantity: offer.offeredQuantity,
                    unitCostMinor: offer.unitCostMinor,
                    deliveryChargeMinor: offer.deliveryChargeMinor,
                    expectedDeliveryDate: offer.expectedDeliveryDate,
                    warrantyTerms: offer.warrantyTerms,
                },
                orderedQuantity: 3,
                createdBy: officerId,
            });

            await assert.rejects(
                createOrder(fixture, 1),
                expectStatus(409)
            );

            assert.equal((await findOrders(fixture)).length, 1);
        }
    );

    await test(
        "Later supplier changes do not rewrite saved order terms.",
        async () => {
            const fixture = await createFixture();
            const order = await createOrder(fixture, 1);

            await SupplierOffer.updateOne(
                { _id: fixture.offer._id },
                {
                    $set: {
                        supplierName: "Changed test supplier",
                        unitPrice: 9999,
                        warrantyTerms: "Changed test warranty",
                    },
                }
            );

            const saved = await PurchaseOrder.findById(order._id);

            assert.equal(
                saved.selectedOffer.supplierName,
                "Temporary integration supplier"
            );
            assert.equal(saved.selectedOffer.unitCostMinor, 260000);
            assert.equal(
                saved.selectedOffer.warrantyTerms,
                "Six-month test warranty"
            );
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

    assert.ok(
        SupplierRequirement.schema.path("purchaseOrderRevision"),
        "Add purchaseOrderRevision to SupplierRequirement before testing."
    );

    assert.ok(Buffer.byteLength(testDatabaseName, "utf8") < 38);

    try {
        await mongoose.connect(process.env.MONGO_URI, {
            dbName: testDatabaseName,
            serverSelectionTimeoutMS: 15000,
        });

        assert.equal(mongoose.connection.name, testDatabaseName);

        await Promise.all([
            Part.init(),
            SupplierRequirement.init(),
            SupplierOffer.init(),
            PurchaseOrder.init(),
            PurchaseCancellation.init(),
            PurchaseReceipt.init(),
            StockMovement.init(),
        ]);

        await runTests();

        console.log(`All ${passed} F3/F6 integration tests passed.`);
    } finally {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === testDatabaseName &&
                testDatabaseName.startsWith("f3f6_")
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
        "F3/F6 integration tests failed:",
        error.name === "AssertionError"
            ? error.message
            : `${error.name}. Check the test code and database access.`
    );

    process.exitCode = 1;
});