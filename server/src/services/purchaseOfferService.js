const mongoose = require("mongoose");

const Part = require("../models/Part");
const PurchaseOrder = require("../models/PurchaseOrder");
const SupplierOffer = require("../models/SupplierOffer");
const SupplierRequirement = require("../models/SupplierRequirement");
const { evaluateSupplierOffer } = require("../utils/supplierQuotationUtils");

const F3_REFERENCE_PREFIX = "F3:";
const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

const offerError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// Optional F6/F12 test fixtures. Strictly gated by environment flags.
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

const isDemoOffersEnabled = () =>
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_PURCHASE_DEMO_OFFERS === "true";

const normalizeText = (value) =>
    typeof value === "string" ? value.trim().toLowerCase() : "";

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isValidObjectIdHex = (value) =>
    typeof value === "string" && OBJECT_ID_HEX_REGEX.test(value);

const toMinorUnits = (amount, label = "Amount") => {
    if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount < 0
    ) {
        throw offerError(
            `${label} must be a non-negative finite number.`,
            409
        );
    }

    const scaled = amount * 100;
    const rounded = Math.round(scaled);

    if (Math.abs(scaled - rounded) > 1e-6) {
        throw offerError(
            `${label} must have at most two decimal places.`,
            409
        );
    }

    if (!Number.isSafeInteger(rounded) || rounded < 0) {
        throw offerError(
            `${label} exceeds the supported currency range.`,
            409
        );
    }

    return rounded;
};

const parseF3OfferReference = (reference) => {
    if (
        typeof reference !== "string" ||
        !reference.startsWith(F3_REFERENCE_PREFIX)
    ) {
        throw offerError("Invalid F3 offer reference format.", 400);
    }

    const offerId = reference.slice(F3_REFERENCE_PREFIX.length);

    if (!isValidObjectIdHex(offerId)) {
        throw offerError("Invalid F3 selected offer ID in reference.", 400);
    }

    return offerId;
};

const toPartSummary = (part) => ({
    _id: part._id,
    partCode: part.partCode,
    name: part.name,
});

const buildPartLookup = async (requirements, session) => {
    const explicitIds = [];
    const specCodes = new Set();
    const nameRegexes = [];
    const seenNames = new Set();

    for (const requirement of requirements) {
        const rawPartId = requirement.part?._id || requirement.part;
        if (rawPartId && mongoose.isObjectIdOrHexString(String(rawPartId))) {
            explicitIds.push(new mongoose.Types.ObjectId(String(rawPartId)));
        }

        const specCode = String(requirement.specificationCode || "")
            .trim()
            .toUpperCase();
        if (specCode) {
            specCodes.add(specCode);
        }

        const nameKey = normalizeText(requirement.partName);
        if (nameKey && !seenNames.has(nameKey)) {
            seenNames.add(nameKey);
            nameRegexes.push(
                new RegExp(`^\\s*${escapeRegex(requirement.partName.trim())}\\s*$`, "i")
            );
        }
    }

    const conditions = [];
    if (explicitIds.length) {
        conditions.push({ _id: { $in: explicitIds } });
    }
    if (specCodes.size) {
        conditions.push({ partCode: { $in: [...specCodes] } });
    }
    if (nameRegexes.length) {
        conditions.push({ name: { $in: nameRegexes } });
    }

    const partsById = new Map();
    const partsByCode = new Map();
    const partsByName = new Map();

    if (!conditions.length) {
        return { partsById, partsByCode, partsByName };
    }

    let query = Part.find({ $or: conditions })
        .select("_id partCode name compatibleModels")
        .lean();

    if (session) {
        query = query.session(session);
    }

    const parts = await query;

    for (const part of parts) {
        partsById.set(String(part._id), part);

        if (part.partCode) {
            partsByCode.set(String(part.partCode).trim().toUpperCase(), part);
        }

        const nameKey = normalizeText(part.name);
        if (nameKey) {
            const list = partsByName.get(nameKey) || [];
            list.push(part);
            partsByName.set(nameKey, list);
        }
    }

    return { partsById, partsByCode, partsByName };
};

const matchPartFromLookup = (requirement, lookup) => {
    const rawPartId = requirement.part?._id || requirement.part;
    if (rawPartId) {
        const linked = lookup.partsById.get(String(rawPartId));
        return linked
            ? { part: toPartSummary(linked), partMatchMethod: "EXPLICIT" }
            : { part: null, partMatchMethod: "MISSING_LINKED_PART" };
    }

    const specCode = String(requirement.specificationCode || "")
        .trim()
        .toUpperCase();
    if (specCode && lookup.partsByCode.has(specCode)) {
        return {
            part: toPartSummary(lookup.partsByCode.get(specCode)),
            partMatchMethod: "SPECIFICATION_CODE",
        };
    }

    const nameKey = normalizeText(requirement.partName);
    const candidates = nameKey ? lookup.partsByName.get(nameKey) || [] : [];

    if (candidates.length === 1) {
        return {
            part: toPartSummary(candidates[0]),
            partMatchMethod: "PART_NAME",
        };
    }

    if (candidates.length > 1) {
        const modelKey = normalizeText(requirement.deviceModel);
        const compatible = modelKey
            ? candidates.filter(
                  (candidate) =>
                      Array.isArray(candidate.compatibleModels) &&
                      candidate.compatibleModels.some(
                          (model) => normalizeText(model) === modelKey
                      )
              )
            : [];

        if (compatible.length === 1) {
            return {
                part: toPartSummary(compatible[0]),
                partMatchMethod: "PART_NAME",
            };
        }

        return { part: null, partMatchMethod: "AMBIGUOUS_NAME" };
    }

    return { part: null, partMatchMethod: "UNLINKED" };
};

const resolvePartForRequirement = async (requirement, session) => {
    const lookup = await buildPartLookup([requirement], session);
    return matchPartFromLookup(requirement, lookup);
};

const loadAllocatedQuantitiesByReference = async (references, session) => {
    const allocatedByReference = new Map();

    if (!references.length) {
        return allocatedByReference;
    }

    let query = PurchaseOrder.find({
        "selectedOffer.source": "F3",
        "selectedOffer.reference": { $in: references },
        approvalStatus: { $in: ["PENDING", "APPROVED"] },
    })
        .select("selectedOffer.reference orderedQuantity cancelledQuantity")
        .lean();

    if (session) {
        query = query.session(session);
    }

    const existingOrders = await query;

    for (const order of existingOrders) {
        if (
            !Number.isSafeInteger(order.orderedQuantity) ||
            !Number.isSafeInteger(order.cancelledQuantity) ||
            order.orderedQuantity <= 0 ||
            order.cancelledQuantity < 0 ||
            order.cancelledQuantity > order.orderedQuantity
        ) {
            throw offerError(
                "An existing F3 purchase order has inconsistent quantities.",
                409
            );
        }

        const ref = order.selectedOffer?.reference;
        const nextTotal =
            (allocatedByReference.get(ref) || 0) +
            (order.orderedQuantity - order.cancelledQuantity);

        if (!Number.isSafeInteger(nextTotal)) {
            throw offerError(
                "The existing F3 purchasing quantity is invalid.",
                409
            );
        }

        allocatedByReference.set(ref, nextTotal);
    }

    return allocatedByReference;
};

const validateF3OfferFields = (offer, requirement) => {
    if (!Number.isSafeInteger(requirement.requiredQuantity) || requirement.requiredQuantity <= 0) {
        throw offerError(
            "The selected F3 requirement has an invalid required quantity.",
            409
        );
    }

    if (!Number.isSafeInteger(offer.offeredQuantity) || offer.offeredQuantity <= 0) {
        throw offerError(
            "The selected F3 supplier offer has an invalid offered quantity.",
            409
        );
    }

    const deliveryDate = new Date(offer.expectedDeliveryDate);
    if (!offer.expectedDeliveryDate || Number.isNaN(deliveryDate.getTime())) {
        throw offerError(
            "The selected F3 supplier offer has an invalid delivery date.",
            409
        );
    }

    const supplierName = String(offer.supplierName || "").trim();
    const specification = String(offer.offeredSpecification || "").trim();
    const warrantyTerms = String(offer.warrantyTerms || "").trim();

    if (!supplierName || supplierName.length > 150) {
        throw offerError(
            "The selected F3 supplier name is missing or exceeds 150 characters.",
            409
        );
    }

    if (!specification || specification.length > 1000) {
        throw offerError(
            "The selected F3 specification is missing or exceeds 1000 characters.",
            409
        );
    }

    if (!warrantyTerms || warrantyTerms.length > 1000) {
        throw offerError(
            "The selected F3 warranty terms are missing or exceed 1000 characters.",
            409
        );
    }

    return {
        deliveryDate,
        supplierName,
        specification,
        warrantyTerms,
    };
};

const buildF3Offer = ({
    requirement,
    offer,
    part,
    partMatchMethod,
    allocatedQuantity,
}) => {
    const {
        deliveryDate,
        supplierName,
        specification,
        warrantyTerms,
    } = validateF3OfferFields(offer, requirement);

    const evaluation = evaluateSupplierOffer(offer, requirement);
    if (!evaluation.isEligible) {
        throw offerError(
            `The selected F3 offer is no longer eligible: ${evaluation.ineligibilityReasons.join(", ")}.`,
            409
        );
    }

    const unitCostMinor = toMinorUnits(offer.unitPrice, "Unit price");
    const deliveryChargeMinor = toMinorUnits(
        offer.deliveryCharge,
        "Delivery charge"
    );

    const requirementTotalMinor =
        requirement.requiredQuantity * unitCostMinor + deliveryChargeMinor;

    if (!Number.isSafeInteger(requirementTotalMinor) || requirementTotalMinor < 0) {
        throw offerError(
            "The selected F3 offer total exceeds the supported range.",
            409
        );
    }

    const reference = `${F3_REFERENCE_PREFIX}${String(offer._id)}`;
    const remainingQuantity = Math.max(
        0,
        requirement.requiredQuantity - allocatedQuantity
    );

    return {
        source: "F3",
        reference,
        requirementId: requirement._id,
        selectedOfferId: offer._id,
        partName: requirement.partName,
        deviceModel: requirement.deviceModel,
        specificationCode: offer.specificationCode,
        supplierName,
        specification,
        offeredQuantity: offer.offeredQuantity,
        requiredQuantity: requirement.requiredQuantity,
        allocatedQuantity,
        remainingQuantity,
        unitCostMinor,
        deliveryChargeMinor,
        requirementTotalMinor,
        expectedDeliveryDate: deliveryDate,
        warrantyTerms,
        part,
        partMatchMethod,
        isPartLinked: Boolean(part),
        isOrderable: Boolean(part) && remainingQuantity > 0,
        selectedAt: requirement.selectedAt,
    };
};

const buildDemoOffer = (offer, part) => {
    const expectedDeliveryDate = new Date();
    expectedDeliveryDate.setUTCDate(expectedDeliveryDate.getUTCDate() + 7);

    return {
        source: "DEMO",
        reference: offer.reference,
        partName: part.name,
        deviceModel: "",
        specificationCode: part.partCode,
        supplierName: offer.supplierName,
        specification: offer.specification,
        offeredQuantity: offer.offeredQuantity,
        requiredQuantity: offer.offeredQuantity,
        allocatedQuantity: 0,
        remainingQuantity: offer.offeredQuantity,
        unitCostMinor: offer.unitCostMinor,
        deliveryChargeMinor: offer.deliveryChargeMinor,
        requirementTotalMinor:
            offer.offeredQuantity * offer.unitCostMinor +
            offer.deliveryChargeMinor,
        expectedDeliveryDate,
        warrantyTerms: offer.warrantyTerms,
        part: toPartSummary(part),
        partMatchMethod: "DEMO",
        isPartLinked: true,
        isOrderable: true,
    };
};

const listDemoOffers = async () => {
    if (!isDemoOffersEnabled()) {
        return [];
    }

    const parts = await Part.find({
        partCode: { $in: demoOffers.map((offer) => offer.partCode) },
    })
        .select("_id partCode name")
        .lean();

    const partsByCode = new Map(parts.map((part) => [part.partCode, part]));

    return demoOffers.flatMap((offer) => {
        const part = partsByCode.get(offer.partCode);
        return part ? [buildDemoOffer(offer, part)] : [];
    });
};

const listF3SelectedOffers = async ({ includeUnlinked = false } = {}) => {
    const requirements = await SupplierRequirement.find({
        status: "selected",
        selectedOfferId: { $ne: null },
    })
        .sort({ selectedAt: -1, updatedAt: -1, _id: -1 })
        .lean();

    if (!requirements.length) {
        return [];
    }

    const offerIds = requirements.map((requirement) => requirement.selectedOfferId);

    const [offers, partLookup, allocatedByReference] = await Promise.all([
        SupplierOffer.find({ _id: { $in: offerIds } }).lean(),
        buildPartLookup(requirements),
        loadAllocatedQuantitiesByReference(
            offerIds.map((id) => `${F3_REFERENCE_PREFIX}${String(id)}`)
        ),
    ]);

    const offersById = new Map(offers.map((offer) => [String(offer._id), offer]));
    const results = [];

    for (const requirement of requirements) {
        const offer = offersById.get(String(requirement.selectedOfferId));

        if (!offer || String(offer.requirementId) !== String(requirement._id)) {
            continue;
        }

        const { part, partMatchMethod } = matchPartFromLookup(
            requirement,
            partLookup
        );

        if (!part && !includeUnlinked) {
            continue;
        }

        const reference = `${F3_REFERENCE_PREFIX}${String(offer._id)}`;
        const allocatedQuantity = allocatedByReference.get(reference) || 0;

        try {
            results.push(
                buildF3Offer({
                    requirement,
                    offer,
                    part,
                    partMatchMethod,
                    allocatedQuantity,
                })
            );
        } catch (error) {
            // Skip malformed legacy rows from the listing rather than breaking the whole dropdown.
            console.warn(
                `Skipping invalid F3 selected offer ${reference}:`,
                error.message
            );
        }
    }

    return results;
};

const listSelectedPurchaseOffers = async (options = {}) => {
    const { includeUnlinked = false } = options;

    const [f3Offers, demo] = await Promise.all([
        listF3SelectedOffers({ includeUnlinked }),
        listDemoOffers(),
    ]);

    return [...f3Offers, ...demo];
};

const getSelectedF3Offer = async (reference, session) => {
    const offerId = parseF3OfferReference(reference);

    let offerQuery = SupplierOffer.findById(offerId).lean();
    if (session) {
        offerQuery = offerQuery.session(session);
    }

    const offer = await offerQuery;
    if (!offer) {
        throw offerError("Selected F3 supplier offer not found.", 404);
    }

    let requirementQuery = SupplierRequirement.findOne({
        _id: offer.requirementId,
        status: "selected",
        selectedOfferId: offer._id,
    }).lean();
    if (session) {
        requirementQuery = requirementQuery.session(session);
    }

    const requirement = await requirementQuery;
    if (!requirement) {
        throw offerError(
            "This supplier offer is no longer the active selection for its requirement.",
            409
        );
    }

    const { part, partMatchMethod } = await resolvePartForRequirement(
        requirement,
        session
    );

    if (!part) {
        const messageByReason = {
            MISSING_LINKED_PART:
                "The inventory part linked to this F3 requirement no longer exists. Relink it in Supplier Quotation Comparison.",
            AMBIGUOUS_NAME:
                "Multiple inventory parts match this F3 requirement name. Link the exact part in Supplier Quotation Comparison.",
            UNLINKED:
                "This selected F3 offer is not linked to an inventory part. Link the requirement to a part in Supplier Quotation Comparison first.",
        };

        throw offerError(
            messageByReason[partMatchMethod] || messageByReason.UNLINKED,
            409
        );
    }

    const canonicalReference = `${F3_REFERENCE_PREFIX}${String(offer._id)}`;
    const allocatedByReference = await loadAllocatedQuantitiesByReference(
        [canonicalReference],
        session
    );

    return buildF3Offer({
        requirement,
        offer,
        part,
        partMatchMethod,
        allocatedQuantity: allocatedByReference.get(canonicalReference) || 0,
    });
};

const getSelectedPurchaseOffer = async (reference, session) => {
    if (
        typeof reference !== "string" ||
        !reference.trim() ||
        reference.length > 200
    ) {
        throw offerError("A selected offer reference is required.", 400);
    }

    const trimmed = reference.trim();

    if (trimmed.startsWith(F3_REFERENCE_PREFIX)) {
        return getSelectedF3Offer(trimmed, session);
    }

    if (!trimmed.startsWith("DEMO-F6-")) {
        throw offerError("Unsupported selected offer reference format.", 400);
    }

    if (!isDemoOffersEnabled()) {
        throw offerError("F6 demonstration offers are disabled.", 403);
    }

    const offer = demoOffers.find((item) => item.reference === trimmed);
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
    F3_REFERENCE_PREFIX,
    isDemoOffersEnabled,
    toMinorUnits,
    parseF3OfferReference,
    resolvePartForRequirement,
    listSelectedPurchaseOffers,
    getSelectedPurchaseOffer,
};