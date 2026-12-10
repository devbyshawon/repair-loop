const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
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

const createPurchaseOrder = async ({
    offerReference,
    orderedQuantity,
    createdBy,
}) => {
    validateUserId(createdBy);

    if (
        !Number.isSafeInteger(orderedQuantity) ||
        orderedQuantity <= 0
    ) {
        throw orderError("Order quantity must be a positive whole number.");
    }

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
            };

            getOrderTotals(orderData);

            const [order] = await PurchaseOrder.create(
                [orderData],
                { session }
            );

            result = order;
        });

        return result;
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