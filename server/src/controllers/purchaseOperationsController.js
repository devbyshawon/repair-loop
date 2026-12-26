const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseReceipt = require("../models/PurchaseReceipt");
const PurchaseCancellation = require("../models/PurchaseCancellation");
const PurchaseEmailAttempt = require("../models/PurchaseEmailAttempt");

const {
    recordPurchaseReceipt,
} = require("../services/purchaseReceiptService");
const {
    cancelOutstandingQuantity,
} = require("../services/purchaseCancellationService");
const {
    sendPurchaseOrder,
} = require("../services/purchaseEmailService");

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

const recordDelivery = async (req, res, next) => {
    try {
        const body = req.body || {};

        const result = await recordPurchaseReceipt({
            orderId: req.params.id,
            recordedBy: req.user._id,
            acceptedQuantity: body.acceptedQuantity,
            damagedQuantity: body.damagedQuantity,
            incorrectQuantity: body.incorrectQuantity,
            shortageQuantity: body.shortageQuantity,
            reason: body.reason,
            receivedAt: body.receivedAt,
            operationKey: body.operationKey,
        });

        return res.status(201).json({
            success: true,
            message:
                result.receipt.acceptedQuantity > 0
                    ? "Delivery recorded. Accepted quantities increased inventory."
                    : "Delivery report recorded. Inventory was unchanged.",
            ...result,
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const cancelQuantity = async (req, res, next) => {
    try {
        const body = req.body || {};

        const result = await cancelOutstandingQuantity({
            orderId: req.params.id,
            quantity: body.quantity,
            reason: body.reason,
            cancelledBy: req.user._id,
            operationKey: body.operationKey,
        });

        return res.status(201).json({
            success: true,
            message: "Outstanding quantity cancelled. Inventory was unchanged.",
            ...result,
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const sendOrderEmail = async (req, res, next) => {
    try {
        const result = await sendPurchaseOrder({
            orderId: req.params.id,
            requestedBy: req.user._id,
            operationKey: req.body?.operationKey,
        });

        const statusCode =
            result.attempt.status === "SENT"
                ? 200
                : result.attempt.status === "FAILED"
                  ? 502
                  : 503;

        return res.status(statusCode).json({
            success: result.attempt.status === "SENT",
            message: result.attempt.message,
            ...result,
        });
    } catch (error) {
        return handleError(error, res, next);
    }
};

const historySources = {
    receipts: {
        model: PurchaseReceipt,
        populate: [
            { path: "recordedBy", select: "fullName role" },
        ],
    },
    cancellations: {
        model: PurchaseCancellation,
        populate: [
            { path: "cancelledBy", select: "fullName role" },
        ],
    },
    emails: {
        model: PurchaseEmailAttempt,
        populate: [
            { path: "requestedBy", select: "fullName role" },
            { path: "resolvedBy", select: "fullName role" },
        ],
    },
};

const getOrderHistory = async (req, res, next) => {
    try {
        const { id } = req.params;
        const type = req.query.type || "receipts";
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 10);

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase order ID.",
            });
        }

        if (!Object.hasOwn(historySources, type)) {
            return res.status(400).json({
                success: false,
                message: "History type must be receipts, cancellations, or emails.",
            });
        }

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

        const exists = await PurchaseOrder.exists({ _id: id });

        if (!exists) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found.",
            });
        }

        const source = historySources[type];
        const filter = { purchaseOrder: id };

        const [records, total] = await Promise.all([
            source.model.find(filter)
                .populate(source.populate)
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            source.model.countDocuments(filter),
        ]);

        return res.json({
            success: true,
            type,
            records,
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

module.exports = {
    recordDelivery,
    cancelQuantity,
    sendOrderEmail,
    getOrderHistory,
};