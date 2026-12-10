const Part = require("../models/Part");

const offerError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// F6 test fixtures only. Replace this provider with F3 integration later.
const demoOffers = [
    {
        reference: "DEMO-F6-ONEPLUS-001",
        partCode: "TEST-ONEPLUS-NORD-SCREEN",
        supplierName: "Demo Screen Supplier A",
        specification: "Replacement screen for OnePlus Nord",
        offeredQuantity: 20,
        unitCostMinor: 270000,
        deliveryChargeMinor: 15000,
        warrantyTerms: "Demonstration warranty: six months.",
    },
    {
        reference: "DEMO-F6-A14-001",
        partCode: "TEST-A14-SCREEN",
        supplierName: "Demo Screen Supplier B",
        specification: "Replacement screen for Samsung Galaxy A14",
        offeredQuantity: 20,
        unitCostMinor: 250000,
        deliveryChargeMinor: 10000,
        warrantyTerms: "Demonstration warranty: three months.",
    },
];

const demoOffersEnabled = () =>
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_PURCHASE_DEMO_OFFERS === "true";

const buildDemoOffer = (offer, part) => {
    const expectedDeliveryDate = new Date();
    expectedDeliveryDate.setUTCDate(
        expectedDeliveryDate.getUTCDate() + 7
    );

    return {
        source: "DEMO",
        reference: offer.reference,
        supplierName: offer.supplierName,
        specification: offer.specification,
        offeredQuantity: offer.offeredQuantity,
        unitCostMinor: offer.unitCostMinor,
        deliveryChargeMinor: offer.deliveryChargeMinor,
        expectedDeliveryDate,
        warrantyTerms: offer.warrantyTerms,
        part: {
            _id: part._id,
            partCode: part.partCode,
            name: part.name,
        },
    };
};

const listSelectedPurchaseOffers = async () => {
    if (!demoOffersEnabled()) {
        return [];
    }

    const parts = await Part.find({
        partCode: {
            $in: demoOffers.map((offer) => offer.partCode),
        },
    })
        .select("_id partCode name")
        .lean();

    const partsByCode = new Map(
        parts.map((part) => [part.partCode, part])
    );

    return demoOffers.flatMap((offer) => {
        const part = partsByCode.get(offer.partCode);

        return part ? [buildDemoOffer(offer, part)] : [];
    });
};

const getSelectedPurchaseOffer = async (reference, session) => {
    if (
        typeof reference !== "string" ||
        !reference.trim() ||
        reference.length > 200
    ) {
        throw offerError("A selected offer reference is required.");
    }

    if (!reference.startsWith("DEMO-F6-")) {
        throw offerError(
            "F3 selected-offer integration is not available yet.",
            503
        );
    }

    if (!demoOffersEnabled()) {
        throw offerError(
            "F6 demonstration offers are disabled.",
            403
        );
    }

    const offer = demoOffers.find(
        (item) => item.reference === reference
    );

    if (!offer) {
        throw offerError("Demonstration offer not found.", 404);
    }

    let query = Part.findOne({ partCode: offer.partCode })
        .select("_id partCode name")
        .lean();

    if (session) {
        query = query.session(session);
    }

    const part = await query;

    if (!part) {
        throw offerError(
            "The inventory part linked to this offer was not found.",
            404
        );
    }

    return buildDemoOffer(offer, part);
};

module.exports = {
    listSelectedPurchaseOffers,
    getSelectedPurchaseOffer,
};