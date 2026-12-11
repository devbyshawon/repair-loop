const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const SupplierRequirement = require("../models/SupplierRequirement");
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

    /*
     * Write to the shared requirement inside this transaction.
     * Concurrent order creations must contend on this document,
     * so a transaction retry checks the allowance again.
     */
    const requirement = await SupplierRequirement.findOneAndUpdate(
        {
            _id: offer.requirementId,
            status: "selected",
            selectedOfferId: offer.reference.slice(3),
            partId: offer.part._id,
            requiredQuantity: offer.requiredQuantity,
        },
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

    /*
     * Include existing orders created before this protection was added.
     * Their immutable offer reference identifies the same F3 selection.
     */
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