const mongoose = require("mongoose");

const ReplenishmentPlan = require("../models/ReplenishmentPlan");
const PurchaseOrder = require("../models/PurchaseOrder");

const {
    createPurchaseOrder,
    getOrderTotals,
} = require("../services/purchaseOrderService");

const {
    listSelectedPurchaseOffers,
} = require("../services/purchaseOfferService");

const {
    planningError,
    requireWholeNumber,
} = require("../utils/replenishmentUtils");

const asyncHandler = (handler) => async (req, res, next) => {
    try {
        await handler(req, res, next);
    } catch (error) {
        if (
            error.code === 11000 ||
            error.name === "VersionError"
        ) {
            return res.status(409).json({
                success: false,
                message: "The operation already exists or the record changed. Refresh and check.",
            });
        }

        if (
            error.name === "ValidationError" ||
            error.name === "CastError"
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (
            Number.isInteger(error.statusCode) &&
            error.statusCode >= 400 &&
            error.statusCode < 500
        ) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

const getSelectedOffers = asyncHandler(async (req, res) => {
    const offers = await listSelectedPurchaseOffers({
        includeUnlinked: true,
    });

    res.json({
        success: true,
        data: offers,
    });
});

const getPlanPurchasing = asyncHandler(async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
        throw planningError("Invalid replenishment plan ID.");
    }

    const plan = await ReplenishmentPlan.findById(req.params.id)
        .lean();

    if (!plan) {
        throw planningError("Replenishment plan not found.", 404);
    }

    const orders = await PurchaseOrder.find({
        replenishmentPlan: plan._id,
    })
        .select(
            "orderNumber part replenishmentItem orderedQuantity acceptedQuantity cancelledQuantity approvalStatus emailStatus createdAt createdBy"
        )
        .populate("createdBy", "fullName role")
        .sort({ createdAt: -1, _id: -1 })
        .lean();

    const allocatedByItem = new Map();

    for (const order of orders) {
        if (order.approvalStatus === "REJECTED") {
            continue;
        }

        requireWholeNumber(order.orderedQuantity, "Ordered quantity");
        requireWholeNumber(
            order.cancelledQuantity,
            "Cancelled quantity"
        );

        if (order.cancelledQuantity > order.orderedQuantity) {
            throw planningError(
                "A linked order has inconsistent quantities.",
                409
            );
        }

        const key = String(order.replenishmentItem);

        const allocated =
            (allocatedByItem.get(key) || 0) +
            order.orderedQuantity -
            order.cancelledQuantity;

        if (!Number.isSafeInteger(allocated)) {
            throw planningError("Allocated quantity is too large.", 409);
        }

        allocatedByItem.set(key, allocated);
    }

    const items = plan.items.map((item) => {
        const allocatedQuantity =
            allocatedByItem.get(String(item._id)) || 0;

        return {
            itemId: item._id,
            partId: item.part,
            partCode: item.partCode,
            partName: item.partName,
            plannedQuantity: item.plannedQuantity,
            allocatedQuantity,
            remainingQuantity: Math.max(
                0,
                item.plannedQuantity - allocatedQuantity
            ),
        };
    });

    res.json({
        success: true,
        status: plan.status,
        items,
        orders,
    });
});

const createPlanOrder = asyncHandler(async (req, res) => {
    const body = req.body || {};

    const order = await createPurchaseOrder({
        planId: req.params.id,
        itemId: req.params.itemId,
        offerReference: body.offerReference,
        orderedQuantity: body.orderedQuantity,
        operationKey: body.operationKey,
        createdBy: req.user._id,
    });

    res.status(201).json({
        success: true,
        message: "Purchase order prepared from the plan. F6 Manager approval is required.",
        data: {
            ...order.toObject(),
            ...getOrderTotals(order),
        },
    });
});

module.exports = {
    getSelectedOffers,
    getPlanPurchasing,
    createPlanOrder,
};