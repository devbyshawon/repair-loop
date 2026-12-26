const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const {
    listSelectedPurchaseOffers,
} = require("../services/purchaseOfferService");
const {
    createPurchaseOrder,
    reviewPurchaseOrder,
    getOrderTotals,
} = require("../services/purchaseOrderService");

const presentOrder = (document) => {
    const order =
        typeof document.toObject === "function"
            ? document.toObject()
            : document;

    const outstandingQuantity =
        order.orderedQuantity -
        order.acceptedQuantity -
        order.cancelledQuantity;

    let fulfillmentStatus = "AWAITING_DELIVERY";

    if (order.approvalStatus !== "APPROVED") {
        fulfillmentStatus = "NOT_ORDERED";
    } else if (outstandingQuantity === 0) {
        if (order.acceptedQuantity === order.orderedQuantity) {
            fulfillmentStatus = "RECEIVED";
        } else if (order.cancelledQuantity === order.orderedQuantity) {
            fulfillmentStatus = "CANCELLED";
        } else {
            fulfillmentStatus = "CLOSED";
        }
    } else if (order.acceptedQuantity > 0) {
        fulfillmentStatus = "PARTIALLY_RECEIVED";
    } else if (order.cancelledQuantity > 0) {
        fulfillmentStatus = "PARTIALLY_CANCELLED";
    } else if (order.emailStatus !== "SENT") {
        fulfillmentStatus = "NOT_SENT";
    }

    return {
        ...order,
        ...getOrderTotals(order),
        outstandingQuantity,
        fulfillmentStatus,
    };
};

const handleError = (error, res, next) => {
    if (error.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: error.message,
        });
    }

    if (error.name === "VersionError" || error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "The record changed or already exists. Refresh and check.",
        });
    }

    if (error.statusCode) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.message,
        });
    }

    return next(error);
};

const getSelectedOffers = async (req, res, next) => {
    try {
        const offers = await listSelectedPurchaseOffers({
            includeUnlinked: true,
        });

        const orderableCount = offers.filter((offer) => offer.isOrderable).length;
        const unlinkedCount = offers.filter((offer) => !offer.isPartLinked).length;
        const f3Count = offers.filter((offer) => offer.source === "F3").length;
        const demoCount = offers.filter((offer) => offer.source === "DEMO").length;

        let message = "No selected supplier offers are available.";
        if (offers.length > 0 && unlinkedCount === offers.length) {
            message =
                "Selected supplier offers were found, but none are linked to an inventory part yet.";
        } else if (offers.length > 0 && unlinkedCount > 0) {
            message =
                `Loaded ${orderableCount} orderable offer(s) and ${unlinkedCount} unlinked F3 offer(s).`;
        } else if (offers.length > 0 && orderableCount === 0) {
            message =
                "All selected supplier offers have already been fully allocated to active purchase orders.";
        } else if (demoCount > 0 && f3Count === 0) {
            message =
                "Showing development demo offers because no selected F3 offers were found.";
        } else if (offers.length > 0) {
            message = `Loaded ${orderableCount} orderable supplier offer(s).`;
        }

        return res.json({
            success: true,
            offers,
            summary: {
                totalCount: offers.length,
                orderableCount,
                unlinkedCount,
                f3Count,
                demoCount,
            },
            message,
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const listOrders = async (req, res, next) => {
    try {
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);
        const filter = {};

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 100000 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid page or limit.",
            });
        }

        if (req.query.approvalStatus) {
            if (
                !["PENDING", "APPROVED", "REJECTED"].includes(
                    req.query.approvalStatus
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid approval status.",
                });
            }

            filter.approvalStatus = req.query.approvalStatus;
        }

        const [orders, total] = await Promise.all([
            PurchaseOrder.find(filter)
                .populate("part", "partCode name availableQuantity")
                .populate("createdBy", "fullName role")
                .populate("reviewedBy", "fullName role")
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            PurchaseOrder.countDocuments(filter),
        ]);

        return res.json({
            success: true,
            orders: orders.map(presentOrder),
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const getOrder = async (req, res, next) => {
    try {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase order ID.",
            });
        }

        const order = await PurchaseOrder.findById(req.params.id)
            .populate("part", "partCode name availableQuantity")
            .populate("createdBy", "fullName role")
            .populate("reviewedBy", "fullName role")
            .lean();

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found.",
            });
        }

        return res.json({
            success: true,
            order: presentOrder(order),
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const createOrder = async (req, res, next) => {
    try {
        const { offerReference, orderedQuantity } = req.body || {};

        const order = await createPurchaseOrder({
            offerReference,
            orderedQuantity,
            createdBy: req.user._id,
        });

        return res.status(201).json({
            success: true,
            message: "Purchase order created. Manager approval is required.",
            order: presentOrder(order),
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const reviewOrder = async (req, res, next) => {
    try {
        const { decision, reviewReason } = req.body || {};

        const order = await reviewPurchaseOrder({
            orderId: req.params.id,
            reviewerId: req.user._id,
            decision,
            reviewReason,
        });

        return res.json({
            success: true,
            message:
                order.approvalStatus === "APPROVED"
                    ? "Purchase order approved. It has not been emailed yet."
                    : "Purchase order rejected. Stock was unchanged.",
            order: presentOrder(order),
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

module.exports = {
    getSelectedOffers,
    listOrders,
    getOrder,
    createOrder,
    reviewOrder,
};