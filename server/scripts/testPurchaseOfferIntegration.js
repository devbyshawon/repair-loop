const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const Part = require("../src/models/Part");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const ReplenishmentPlan = require("../src/models/ReplenishmentPlan");
const StockMovement = require("../src/models/StockMovement");
const SupplierOffer = require("../src/models/SupplierOffer");
const SupplierRequirement = require("../src/models/SupplierRequirement");

const {
    F3_REFERENCE_PREFIX,
    toMinorUnits,
    parseF3OfferReference,
    listSelectedPurchaseOffers,
    getSelectedPurchaseOffer,
} = require("../src/services/purchaseOfferService");

const {
    createPurchaseOrder,
    reviewPurchaseOrder,
    getOrderTotals,
} = require("../src/services/purchaseOrderService");

const {
    createReplenishmentPlan,
    reviewReplenishmentPlan,
} = require("../src/services/replenishmentPlanService");

const {
    linkSupplierRequirementPart,
} = require("../src/controllers/supplierRequirementController");

const databaseName = `f3f6int_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
const officerId = new mongoose.Types.ObjectId();
const managerId = new mongoose.Types.ObjectId();

let databaseReady = false;
let passed = 0;

const test = async (name, action) => {
    await action();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const expectStatus = (status) => (error) => error.statusCode === status;

const createSelectedRequirementAndOffer = async ({
    part = null,
    partName,
    deviceModel,
    requiredSpecification = "Standard OEM grade",
    specificationCode,
    requiredQuantity,
    supplierName,
    offeredQuantity,
    unitPrice,
    deliveryCharge,
    warrantyTerms = "Six months supplier warranty",
}) => {
    const requirement = await SupplierRequirement.create({
        part,
        partName,
        deviceModel,
        requiredSpecification,
        specificationCode,
        requiredQuantity,
        status: "open",
    });

    const offer = await SupplierOffer.create({
        requirementId: requirement._id,
        supplierName,
        offeredSpecification: requiredSpecification,
        specificationCode,
        offeredQuantity,
        unitPrice,
        deliveryCharge,
        expectedDeliveryDate: new Date("2027-01-10T00:00:00.000Z"),
        warrantyTerms,
    });

    await SupplierRequirement.updateOne(
        { _id: requirement._id },
        {
            $set: {
                status: "selected",
                selectedOfferId: offer._id,
                selectedBy: managerId,
                selectionReason: "Best eligible supplier offer for verification.",
                selectedAt: new Date(),
            },
        }
    );

    return {
        requirement: await SupplierRequirement.findById(requirement._id),
        offer,
        reference: `${F3_REFERENCE_PREFIX}${String(offer._id)}`,
    };
};

const runLinkController = async (requirementId, partId) => {
    let statusCode = 200;
    let body = null;
    const req = { params: { id: String(requirementId) }, body: { partId: String(partId) } };
    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(payload) {
            body = payload;
            return this;
        },
    };
    await linkSupplierRequirementPart(req, res);
    return { statusCode, body };
};

const main = async () => {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing from server/.env.");
    }

    await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
    databaseReady = true;

    for (const model of [
        Part,
        StockMovement,
        PurchaseOrder,
        ReplenishmentPlan,
        SupplierRequirement,
        SupplierOffer,
    ]) {
        await model.init();
    }

    await test("Safe-integer BDT to minor-unit conversion handles decimals and rejects invalid values.", async () => {
        assert.equal(toMinorUnits(0), 0);
        assert.equal(toMinorUnits(2700), 270000);
        assert.equal(toMinorUnits(19.99), 1999);
        assert.equal(toMinorUnits(0.29), 29);
        assert.equal(toMinorUnits(150.5), 15050);

        assert.throws(() => toMinorUnits(-1), expectStatus(409));
        assert.throws(() => toMinorUnits(NaN), expectStatus(409));
        assert.throws(() => toMinorUnits(Infinity), expectStatus(409));
        assert.throws(() => toMinorUnits(10.123), expectStatus(409));
        assert.throws(() => toMinorUnits(1e15), expectStatus(409));
        assert.throws(() => toMinorUnits("2700"), expectStatus(409));
    });

    await test("Reference validation enforces canonical F3:<24-hex ObjectId>.", async () => {
        const oid = new mongoose.Types.ObjectId();
        assert.equal(parseF3OfferReference(`F3:${oid}`), String(oid));
        assert.throws(() => parseF3OfferReference("F3:not-an-id"), expectStatus(400));
        assert.throws(() => parseF3OfferReference("INVALID-REF"), expectStatus(400));
        await assert.rejects(
            getSelectedPurchaseOffer("UNKNOWN-123"),
            expectStatus(400)
        );
        await assert.rejects(
            getSelectedPurchaseOffer(`F3:${new mongoose.Types.ObjectId()}`),
            expectStatus(404)
        );
    });

    const iphonePart = await Part.create({
        partCode: "RL-DEMO-DSP-002",
        name: "iPhone 13 Display Assembly",
        description: "Replacement OLED display assembly for iPhone 13.",
        compatibleModels: ["iPhone 13"],
        unitCost: 7850,
        reorderLevel: 3,
    });

    const oneplusPart = await Part.create({
        partCode: "TEST-ONEPLUS-NORD-SCREEN",
        name: "OnePlus Nord Replacement Screen",
        description: "Replacement screen for OnePlus Nord.",
        compatibleModels: ["OnePlus Nord"],
        unitCost: 2700,
        reorderLevel: 4,
    });

    let issue1Fixture;
    let issue2Fixture;

    await test("Issue 1: iPhone 13 Display Assembly (DSP-IP13-OLED) resolves to RL-DEMO-DSP-002 with BDT 78,700 total.", async () => {
        issue1Fixture = await createSelectedRequirementAndOffer({
            partName: "iPhone 13 Display Assembly",
            deviceModel: "iPhone 13",
            specificationCode: "DSP-IP13-OLED",
            requiredQuantity: 10,
            supplierName: "Mobile Parts Wholesale",
            offeredQuantity: 12,
            unitPrice: 7850,
            deliveryCharge: 200,
        });

        const prevNodeEnv = process.env.NODE_ENV;
        const prevDemo = process.env.ENABLE_PURCHASE_DEMO_OFFERS;
        process.env.NODE_ENV = "production";
        process.env.ENABLE_PURCHASE_DEMO_OFFERS = "false";

        try {
            const offers = await listSelectedPurchaseOffers();
            const matched = offers.find(
                (item) => item.reference === issue1Fixture.reference
            );
            assert.ok(matched, "Issue 1 offer must appear even with demo offers disabled.");
            assert.equal(matched.source, "F3");
            assert.equal(matched.partMatchMethod, "PART_NAME");
            assert.equal(matched.part.partCode, "RL-DEMO-DSP-002");
            assert.equal(matched.requirementTotalMinor, 7870000);
            assert.equal(matched.remainingQuantity, 10);
            assert.equal(matched.isOrderable, true);
        } finally {
            process.env.NODE_ENV = prevNodeEnv;
            process.env.ENABLE_PURCHASE_DEMO_OFFERS = prevDemo;
        }
    });

    await test("Issue 2: OnePlus Nord (TEST-ONEPLUS-NORD-SCREEN, qty 6, BDT 16,350) works end-to-end with F12 plan.", async () => {
        issue2Fixture = await createSelectedRequirementAndOffer({
            partName: "OnePlus Nord Replacement Screen",
            deviceModel: "OnePlus Nord",
            specificationCode: "TEST-ONEPLUS-NORD-SCREEN",
            requiredQuantity: 6,
            supplierName: "Asif Demo Screen Supplier",
            offeredQuantity: 10,
            unitPrice: 2700,
            deliveryCharge: 150,
        });

        const fetched = await getSelectedPurchaseOffer(issue2Fixture.reference);
        assert.equal(fetched.partMatchMethod, "SPECIFICATION_CODE");
        assert.equal(String(fetched.part._id), String(oneplusPart._id));
        assert.equal(fetched.requirementTotalMinor, 1635000);

        const plan = await createReplenishmentPlan({
            title: "Asif Restock Test",
            createdBy: officerId,
            operationKey: crypto.randomUUID(),
            items: [
                {
                    partId: String(oneplusPart._id),
                    targetLevel: 6,
                    plannedQuantity: 6,
                    adjustmentReason: "Issue 2 integration verification.",
                },
            ],
        });

        const approved = await reviewReplenishmentPlan({
            planId: plan._id,
            reviewerId: managerId,
            decision: "APPROVED",
            reviewReason: "Approved for Issue 2 verification.",
        });

        const order = await createPurchaseOrder({
            planId: approved._id,
            itemId: approved.items[0]._id,
            offerReference: issue2Fixture.reference,
            orderedQuantity: 6,
            createdBy: officerId,
            operationKey: crypto.randomUUID(),
        });

        assert.equal(order.selectedOffer.source, "F3");
        assert.equal(order.selectedOffer.reference, issue2Fixture.reference);
        assert.equal(getOrderTotals(order).totalMinor, 1635000);
        assert.equal((await getSelectedPurchaseOffer(issue2Fixture.reference)).remainingQuantity, 0);
    });

    await test("Partial F3 orders, rejection release, cancellation release, and received retention.", async () => {
        const order1 = await createPurchaseOrder({
            offerReference: issue1Fixture.reference,
            orderedQuantity: 6,
            createdBy: officerId,
        });

        assert.equal(
            (await getSelectedPurchaseOffer(issue1Fixture.reference)).remainingQuantity,
            4
        );

        await assert.rejects(
            createPurchaseOrder({
                offerReference: issue1Fixture.reference,
                orderedQuantity: 5,
                createdBy: officerId,
            }),
            expectStatus(409)
        );

        // Reject order1 -> full 6 released
        await reviewPurchaseOrder({
            orderId: order1._id,
            reviewerId: managerId,
            decision: "REJECTED",
            reviewReason: "Testing full allowance release.",
        });
        assert.equal(
            (await getSelectedPurchaseOffer(issue1Fixture.reference)).remainingQuantity,
            10
        );

        // Create and approve 8, cancel 3, accept 5 -> 5 remain allocated (5 remaining to order)
        const order2 = await createPurchaseOrder({
            offerReference: issue1Fixture.reference,
            orderedQuantity: 8,
            createdBy: officerId,
        });
        await reviewPurchaseOrder({
            orderId: order2._id,
            reviewerId: managerId,
            decision: "APPROVED",
            reviewReason: "Testing partial cancellation and receipt retention.",
        });
        await PurchaseOrder.updateOne(
            { _id: order2._id },
            { $set: { cancelledQuantity: 3, acceptedQuantity: 5, emailStatus: "SENT" } },
            { runValidators: true }
        );

        assert.equal(
            (await getSelectedPurchaseOffer(issue1Fixture.reference)).remainingQuantity,
            5
        );

        const order3 = await createPurchaseOrder({
            offerReference: issue1Fixture.reference,
            orderedQuantity: 5,
            createdBy: officerId,
        });
        assert.equal(order3.orderedQuantity, 5);
        assert.equal(
            (await getSelectedPurchaseOffer(issue1Fixture.reference)).remainingQuantity,
            0
        );
    });

    await test("Explicit part link overrides fallback, missing link does not guess, and active PO blocks relinking.", async () => {
        const missingPartId = new mongoose.Types.ObjectId();
        const broken = await createSelectedRequirementAndOffer({
            part: missingPartId,
            partName: "iPhone 13 Display Assembly",
            deviceModel: "iPhone 13",
            specificationCode: "TEST-ONEPLUS-NORD-SCREEN",
            requiredQuantity: 2,
            supplierName: "Missing Link Supplier",
            offeredQuantity: 5,
            unitPrice: 1000,
            deliveryCharge: 0,
        });

        const hidden = await listSelectedPurchaseOffers();
        assert.ok(!hidden.some((item) => item.reference === broken.reference));

        const visible = await listSelectedPurchaseOffers({ includeUnlinked: true });
        const unlinkedItem = visible.find((item) => item.reference === broken.reference);
        assert.ok(unlinkedItem);
        assert.equal(unlinkedItem.partMatchMethod, "MISSING_LINKED_PART");
        assert.equal(unlinkedItem.isOrderable, false);

        await assert.rejects(
            createPurchaseOrder({
                offerReference: broken.reference,
                orderedQuantity: 1,
                createdBy: officerId,
            }),
            expectStatus(409)
        );

        // Relink broken requirement (no PO yet) -> succeeds
        const relinkOk = await runLinkController(broken.requirement._id, iphonePart._id);
        assert.equal(relinkOk.statusCode, 200);
        const relinkedOffer = await getSelectedPurchaseOffer(broken.reference);
        assert.equal(relinkedOffer.partMatchMethod, "EXPLICIT");
        assert.equal(String(relinkedOffer.part._id), String(iphonePart._id));

        // Create active PO, then attempting to change part must return 409
        await createPurchaseOrder({
            offerReference: broken.reference,
            orderedQuantity: 1,
            createdBy: officerId,
        });
        const relinkBlocked = await runLinkController(broken.requirement._id, oneplusPart._id);
        assert.equal(relinkBlocked.statusCode, 409);
    });

    await test("Ambiguous part name without explicit link is flagged UNLINKED/AMBIGUOUS_NAME.", async () => {
        await Part.create({
            partCode: "DUP-CASE-A",
            name: "Universal Charging Cable",
            description: "Variant A",
            compatibleModels: ["Model X"],
            unitCost: 100,
            reorderLevel: 1,
        });
        await Part.create({
            partCode: "DUP-CASE-B",
            name: "Universal Charging Cable",
            description: "Variant B",
            compatibleModels: ["Model X"],
            unitCost: 120,
            reorderLevel: 1,
        });

        const ambiguous = await createSelectedRequirementAndOffer({
            partName: "Universal Charging Cable",
            deviceModel: "Model X",
            specificationCode: "UNKNOWN-CODE-999",
            requiredQuantity: 2,
            supplierName: "Cable Co",
            offeredQuantity: 5,
            unitPrice: 100,
            deliveryCharge: 0,
        });

        const all = await listSelectedPurchaseOffers({ includeUnlinked: true });
        const found = all.find((item) => item.reference === ambiguous.reference);
        assert.ok(found);
        assert.equal(found.part, null);
        assert.equal(found.partMatchMethod, "AMBIGUOUS_NAME");
    });

    await test("Open requirements are excluded and DEMO offers remain env-gated.", async () => {
        const openReq = await SupplierRequirement.create({
            partName: "Open Test Part",
            deviceModel: "Pixel 8",
            requiredSpecification: "OEM",
            specificationCode: "OPEN-TEST-001",
            requiredQuantity: 3,
            status: "open",
        });
        await SupplierOffer.create({
            requirementId: openReq._id,
            supplierName: "Unselected Supplier",
            offeredSpecification: "OEM",
            specificationCode: "OPEN-TEST-001",
            offeredQuantity: 5,
            unitPrice: 500,
            deliveryCharge: 0,
            expectedDeliveryDate: new Date("2027-01-10T00:00:00.000Z"),
            warrantyTerms: "3 months",
        });

        process.env.NODE_ENV = "production";
        process.env.ENABLE_PURCHASE_DEMO_OFFERS = "false";
        const withoutDemo = await listSelectedPurchaseOffers({ includeUnlinked: true });
        assert.ok(!withoutDemo.some((item) => item.source === "DEMO"));
        assert.ok(!withoutDemo.some((item) => item.specificationCode === "OPEN-TEST-001"));

        process.env.NODE_ENV = "development";
        process.env.ENABLE_PURCHASE_DEMO_OFFERS = "true";
        const withDemo = await listSelectedPurchaseOffers();
        assert.ok(withDemo.some((item) => item.reference === "DEMO-F6-ONEPLUS-001"));
    });

    console.log(`All ${passed} F3-F6-F12 offer integration tests passed.`);
};

main()
    .catch((error) => {
        console.error("FAIL:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        try {
            if (
                databaseReady &&
                mongoose.connection.name === databaseName &&
                databaseName.startsWith("f3f6int_")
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