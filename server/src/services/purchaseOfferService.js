const mongoose = require("mongoose");

const Part = require("../models/Part");
const SupplierRequirement = require("../models/SupplierRequirement");
const {
    evaluateSupplierOffer,
} = require("../utils/supplierQuotationUtils");

// Register the model used by selectedOfferId population.
require("../models/SupplierOffer");

const offerError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// Development fixtures remain available while integration is tested.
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

const toMinorUnits = (value) => {
    if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0
    ) {
        throw offerError("The selected offer has an invalid price.", 409);
    }

    const scaled = value * 100;
    const rounded = Math.round(scaled);

    // Allow ordinary floating-point noise, but reject fractional paisa.
    if (
        !Number.isSafeInteger(rounded) ||
        Math.abs(scaled - rounded) > 0.000001
    ) {
        throw offerError(
            "Selected offer prices must fit whole paisa and safe numeric limits.",
            409
        );
    }

    return rounded;
};

const normalize = (value) =>
    typeof value === "string"
        ? value.trim().toLowerCase()
        : "";

const checkedText = (value, maximum, label) => {
    if (
        typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > maximum
    ) {
        throw offerError(
            `The selected offer has an invalid ${label}.`,
            409
        );
    }

    return value.trim();
};

const buildF3Offer = (requirement) => {
    const offer = requirement.selectedOfferId;
    const part = requirement.partId;

    if (
        requirement.status !== "selected" ||
        !requirement.selectedBy ||
        !requirement.selectedAt ||
        !offer ||
        !part
    ) {
        throw offerError(
            "The requirement needs a completed supplier selection and inventory link.",
            409
        );
    }

    if (
        offer.requirementId.toString() !==
        requirement._id.toString()
    ) {
        throw offerError(
            "The selected offer belongs to a different requirement.",
            409
        );
    }

    if (
        !Number.isSafeInteger(requirement.requiredQuantity) ||
        requirement.requiredQuantity <= 0 ||
        !Number.isSafeInteger(offer.offeredQuantity) ||
        offer.offeredQuantity <= 0
    ) {
        throw offerError(
            "The selected requirement or offer has an invalid quantity.",
            409
        );
    }

    if (!evaluateSupplierOffer(offer, requirement).isEligible) {
        throw offerError(
            "The selected supplier offer is no longer eligible.",
            409
        );
    }

    if (
        normalize(part.name) !== normalize(requirement.partName) ||
        !part.compatibleModels.some(
            (model) =>
                normalize(model) === normalize(requirement.deviceModel)
        )
    ) {
        throw offerError(
            "The linked inventory part does not match the selected requirement.",
            409
        );
    }

    const expectedDeliveryDate = new Date(
        offer.expectedDeliveryDate
    );

    if (Number.isNaN(expectedDeliveryDate.getTime())) {
        throw offerError(
            "The selected offer has an invalid delivery date.",
            409
        );
    }

    return {
        source: "F3",
        reference: `F3-${offer._id.toString()}`,
        requirementId: requirement._id,
        requiredQuantity: requirement.requiredQuantity,
        supplierName: checkedText(
            offer.supplierName,
            150,
            "supplier name"
        ),
        specification: checkedText(
            offer.offeredSpecification,
            1000,
            "specification"
        ),
        offeredQuantity: offer.offeredQuantity,
        unitCostMinor: toMinorUnits(offer.unitPrice),
        deliveryChargeMinor: toMinorUnits(offer.deliveryCharge),
        expectedDeliveryDate,
        warrantyTerms: checkedText(
            offer.warrantyTerms,
            1000,
            "warranty"
        ),
        part: {
            _id: part._id,
            partCode: part.partCode,
            name: part.name,
        },
    };
};

const selectedRequirementsQuery = (filter = {}) =>
    SupplierRequirement.find({
        status: "selected",
        partId: { $ne: null },
        selectedOfferId: { $ne: null },
        ...filter,
    })
        .populate("selectedOfferId")
        .populate({
            path: "partId",
            select: "_id partCode name compatibleModels",
        })
        .sort({ selectedAt: -1, _id: -1 })
        .lean();

const listSelectedPurchaseOffers = async () => {
    const requirements = await selectedRequirementsQuery();
    const f3Offers = [];

    for (const requirement of requirements) {
        try {
            f3Offers.push(buildF3Offer(requirement));
        } catch (error) {
            // Invalid selections cannot be used to prepare orders.
            // Database and programming errors must still surface.
            if (error.statusCode !== 409) {
                throw error;
            }
        }
    }

    if (!demoOffersEnabled()) {
        return f3Offers;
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

    const fixtures = demoOffers.flatMap((offer) => {
        const part = partsByCode.get(offer.partCode);

        return part ? [buildDemoOffer(offer, part)] : [];
    });

    return [...f3Offers, ...fixtures];
};

const getSelectedPurchaseOffer = async (reference, session) => {
    if (
        typeof reference !== "string" ||
        !reference.trim() ||
        reference.length > 200
    ) {
        throw offerError("A selected offer reference is required.");
    }

    const normalizedReference = reference.trim();

    if (normalizedReference.startsWith("F3-")) {
        const offerId = normalizedReference.slice(3);

        if (!mongoose.isObjectIdOrHexString(offerId)) {
            throw offerError("Invalid F3 supplier offer reference.");
        }

        let query = selectedRequirementsQuery({
            selectedOfferId: offerId,
        });

        if (session) {
            query = query.session(session);
        }

        const requirements = await query;

        if (requirements.length !== 1) {
            throw offerError(
                "A unique selected requirement linked to inventory was not found for this offer.",
                409
            );
        }

        return buildF3Offer(requirements[0]);
    }

    if (!normalizedReference.startsWith("DEMO-F6-")) {
        throw offerError("Unsupported selected offer reference.");
    }

    if (!demoOffersEnabled()) {
        throw offerError(
            "F6 demonstration offers are disabled.",
            403
        );
    }

    const offer = demoOffers.find(
        (item) => item.reference === normalizedReference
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