const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const SupplierRequirement = require("../models/SupplierRequirement");
const ReplenishmentPlan = require("../models/ReplenishmentPlan");

const {
    getSelectedPurchaseOffer,
} = require("./purchaseOfferService");

const orderError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const validateUserId = (userId) => {
    if (!mongoose.isObjectIdOrHexString(userId)) {
        throw orderError("A valid authenticated user is required.", 401);
    }
};

const getOrderTotals = (order) => {
    const subtotalMinor =
        order.orderedQuantity * order.selectedOffer.unitCostMinor;

    const totalMinor =
        subtotalMinor + order.selectedOffer.deliveryChargeMinor;

    if (
        !Number.isSafeInteger(subtotalMinor) ||
        !Number.isSafeInteger(totalMinor) ||
        subtotalMinor < 0 ||
        totalMinor < 0
    ) {
        throw orderError("The order total is too large or invalid.");
    }

    return {
        currency: "BDT",
        subtotalMinor,
        deliveryChargeMinor: order.selectedOffer.deliveryChargeMinor,
        totalMinor,
    };
};

const checkF3OrderAllowance = async (
    offer,
    orderedQuantity,
    session
) => {
    if (
        !mongoose.isObjectIdOrHexString(offer.requirementId) ||
        !Number.isSafeInteger(offer.requiredQuantity) ||
        offer.requiredQuantity <= 0
    ) {
        throw orderError(
            "The selected F3 requirement has invalid purchasing details.",
            409
        );
    }

    if (orderedQuantity > offer.requiredQuantity) {
        throw orderError(
            `Order quantity cannot exceed the F3 requirement of ${offer.requiredQuantity}.`
        );
    }

    const selectedOfferId =
            offer.selectedOfferId ||
            new mongoose.Types.ObjectId(offer.reference.slice(3));

    const requirementFilter = {
        _id: offer.requirementId,
        status: "selected",
        selectedOfferId,
        requiredQuantity: offer.requiredQuantity,
    };

    if (offer.partMatchMethod === "EXPLICIT") {
        requirementFilter.part = offer.part._id;
    } else {
        requirementFilter.$or = [
            { part: null },
            { part: { $exists: false } },
        ];
    }

    const requirement = await SupplierRequirement.findOneAndUpdate(
        requirementFilter,
        {
            $inc: { purchaseOrderRevision: 1 },
        },
        {
            session,
            returnDocument: "after",
        }
    );

    if (!requirement) {
        throw orderError(
            "The F3 selection changed. Refresh the selected offers.",
            409
        );
    }

    const existingOrders = await PurchaseOrder.find({
        "selectedOffer.source": "F3",
        "selectedOffer.reference": offer.reference,
        approvalStatus: { $in: ["PENDING", "APPROVED"] },
    })
        .select("orderedQuantity cancelledQuantity")
        .session(session)
        .lean();

    let allocatedQuantity = 0;

    for (const order of existingOrders) {
        if (
            !Number.isSafeInteger(order.orderedQuantity) ||
            !Number.isSafeInteger(order.cancelledQuantity) ||
            order.orderedQuantity <= 0 ||
            order.cancelledQuantity < 0 ||
            order.cancelledQuantity > order.orderedQuantity
        ) {
            throw orderError(
                "An existing F3 order has inconsistent quantities.",
                409
            );
        }

        allocatedQuantity +=
            order.orderedQuantity - order.cancelledQuantity;

        if (!Number.isSafeInteger(allocatedQuantity)) {
            throw orderError(
                "The existing F3 purchasing quantity is invalid.",
                409
            );
        }
    }

    const remainingQuantity = Math.max(
        0,
        offer.requiredQuantity - allocatedQuantity
    );

    if (orderedQuantity > remainingQuantity) {
        throw orderError(
            `Only ${remainingQuantity} units remain available to order for this F3 requirement.`,
            409
        );
    }
};

const checkPlanOrderAllowance = async ({
    planId,
    itemId,
    operationKey,
    offer,
    orderedQuantity,
    session,
}) => {
    if (
        !mongoose.isObjectIdOrHexString(planId) ||
        !mongoose.isObjectIdOrHexString(itemId)
    ) {
        throw orderError("A valid replenishment plan and item are required.");
    }

    if (
        typeof operationKey !== "string" ||
        !operationKey.trim() ||
        operationKey.trim().length > 100
    ) {
        throw orderError(
            "Provide an operation key of up to 100 characters."
        );
    }

    const plan = await ReplenishmentPlan.findById(planId)
        .session(session);

    if (!plan) {
        throw orderError("Replenishment plan not found.", 404);
    }

    if (plan.status !== "APPROVED") {
        throw orderError(
            "Only approved replenishment plans can prepare purchase orders.",
            409
        );
    }

    const item = plan.items.id(itemId);

    if (!item) {
        throw orderError("The item does not belong to this plan.", 404);
    }

    if (String(item.part) !== String(offer.part._id)) {
        throw orderError(
            "The selected supplier offer does not match the plan item.",
            409
        );
    }

    if (
        !Number.isSafeInteger(item.plannedQuantity) ||
        item.plannedQuantity <= 0
    ) {
        throw orderError(
            "This plan item has no approved purchasing quantity.",
            409
        );
    }

    // A write to the shared plan coordinates concurrent order creation.
    // If another request changes it, the transaction retries and
    // recalculates the remaining allowance.
    plan.operationVersion += 1;
    await plan.save({ session });

    const existingOrders = await PurchaseOrder.find({
        replenishmentPlan: plan._id,
        replenishmentItem: item._id,
        approvalStatus: { $in: ["PENDING", "APPROVED"] },
    })
        .select("orderedQuantity cancelledQuantity")
        .session(session)
        .lean();

    let allocatedQuantity = 0;

    for (const order of existingOrders) {
        if (
            !Number.isSafeInteger(order.orderedQuantity) ||
            !Number.isSafeInteger(order.cancelledQuantity) ||
            order.orderedQuantity <= 0 ||
            order.cancelledQuantity < 0 ||
            order.cancelledQuantity > order.orderedQuantity
        ) {
            throw orderError(
                "A linked purchase order has inconsistent quantities.",
                409
            );
        }

        // Received units remain allocated to this plan.
        // Rejected orders and formally cancelled units release allowance.
        allocatedQuantity +=
            order.orderedQuantity - order.cancelledQuantity;

        if (!Number.isSafeInteger(allocatedQuantity)) {
            throw orderError(
                "The allocated plan quantity is too large.",
                409
            );
        }
    }

    const remainingQuantity = Math.max(
        0,
        item.plannedQuantity - allocatedQuantity
    );

    if (orderedQuantity > remainingQuantity) {
        throw orderError(
            `Only ${remainingQuantity} units remain available to order for this plan item.`,
            409
        );
    }

    return {
        replenishmentPlan: plan._id,
        replenishmentItem: item._id,
        replenishmentOperationKey: operationKey.trim(),
    };
};

const createPurchaseOrder = async ({
    offerReference,
    orderedQuantity,
    createdBy,
    planId,
    itemId,
    operationKey,
}) => {
    validateUserId(createdBy);

    if (
        !Number.isSafeInteger(orderedQuantity) ||
        orderedQuantity <= 0
    ) {
        throw orderError("Order quantity must be a positive whole number.");
    }

    const hasPlanInput =
        planId !== undefined ||
        itemId !== undefined ||
        operationKey !== undefined;

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const offer = await getSelectedPurchaseOffer(
                offerReference,
                session
            );

            if (orderedQuantity > offer.offeredQuantity) {
                throw orderError(
                    "Order quantity exceeds the selected offer quantity."
                );
            }

            let planLinks = {};

            if (hasPlanInput) {
                planLinks = await checkPlanOrderAllowance({
                    planId,
                    itemId,
                    operationKey,
                    offer,
                    orderedQuantity,
                    session,
                });
            }

            if (offer.source === "F3") {
                await checkF3OrderAllowance(
                    offer,
                    orderedQuantity,
                    session
                );
            }

            const orderData = {
                part: offer.part._id,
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
                orderedQuantity,
                createdBy,
                ...planLinks,
            };

            getOrderTotals(orderData);

            const [order] = await PurchaseOrder.create(
                [orderData],
                { session }
            );

            result = order;
        });

        return result;
    } catch (error) {
        if (
            hasPlanInput &&
            (error.code === 11000 || error.name === "VersionError")
        ) {
            throw orderError(
                "The order operation already exists or the plan changed. Refresh and check linked orders.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

const reviewPurchaseOrder = async ({
    orderId,
    reviewerId,
    decision,
    reviewReason,
}) => {
    validateUserId(reviewerId);

    if (!mongoose.isObjectIdOrHexString(orderId)) {
        throw orderError("Invalid purchase order ID.");
    }

    if (!["APPROVED", "REJECTED"].includes(decision)) {
        throw orderError("Decision must be APPROVED or REJECTED.");
    }

    if (
        typeof reviewReason !== "string" ||
        !reviewReason.trim() ||
        reviewReason.trim().length > 1000
    ) {
        throw orderError("Provide a review reason of up to 1000 characters.");
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const order = await PurchaseOrder.findById(orderId)
                .session(session);

            if (!order) {
                throw orderError("Purchase order not found.", 404);
            }

            if (order.approvalStatus !== "PENDING") {
                throw orderError(
                    "This purchase order has already been reviewed.",
                    409
                );
            }

            if (order.createdBy.toString() === reviewerId.toString()) {
                throw orderError(
                    "You cannot review your own purchase order.",
                    403
                );
            }

            order.approvalStatus = decision;
            order.reviewedBy = reviewerId;
            order.reviewedAt = new Date();
            order.reviewReason = reviewReason.trim();
            order.operationVersion += 1;

            await order.save({ session });

            result = order;
        });

        return result;
    } finally {
        await session.endSession();
    }
};

module.exports = {
    createPurchaseOrder,
    reviewPurchaseOrder,
    getOrderTotals,
};