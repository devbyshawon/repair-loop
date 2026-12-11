const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseEmailAttempt = require("../models/PurchaseEmailAttempt");

const STALE_SENDING_MS = 5 * 60 * 1000;

const resolutionError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const resolvePurchaseEmail = async ({
    orderId,
    attemptId,
    resolvedBy,
    outcome,
    resolutionNote,
}) => {
    if (!mongoose.isObjectIdOrHexString(orderId)) {
        throw resolutionError("Invalid purchase order ID.");
    }

    if (!mongoose.isObjectIdOrHexString(attemptId)) {
        throw resolutionError("Invalid email attempt ID.");
    }

    if (!mongoose.isObjectIdOrHexString(resolvedBy)) {
        throw resolutionError(
            "A valid authenticated reviewer is required.",
            401
        );
    }

    if (!["SENT", "FAILED"].includes(outcome)) {
        throw resolutionError(
            "The resolution must be SENT or FAILED."
        );
    }

    if (
        typeof resolutionNote !== "string" ||
        !resolutionNote.trim() ||
        resolutionNote.trim().length > 1000
    ) {
        throw resolutionError(
            "Describe the evidence checked in up to 1,000 characters."
        );
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const order = await PurchaseOrder.findById(orderId)
                .session(session);

            if (!order) {
                throw resolutionError(
                    "Purchase order not found.",
                    404
                );
            }

            const attempt = await PurchaseEmailAttempt.findOne({
                _id: attemptId,
                purchaseOrder: order._id,
            }).session(session);

            if (!attempt) {
                throw resolutionError(
                    "Email attempt not found for this order.",
                    404
                );
            }

            if (attempt.resolvedAs) {
                throw resolutionError(
                    "This email attempt has already been resolved.",
                    409
                );
            }

            if (
                order.approvalStatus !== "APPROVED" ||
                !["SENDING", "UNKNOWN"].includes(order.emailStatus) ||
                !["SENDING", "UNKNOWN"].includes(attempt.status) ||
                order.emailStatus !== attempt.status
            ) {
                throw resolutionError(
                    "The email state changed or does not require resolution. Refresh the order.",
                    409
                );
            }

            const latestAttempt = await PurchaseEmailAttempt.findOne({
                purchaseOrder: order._id,
            })
                .sort({ createdAt: -1, _id: -1 })
                .select("_id")
                .session(session);

            if (
                !latestAttempt ||
                !latestAttempt._id.equals(attempt._id)
            ) {
                throw resolutionError(
                    "Only the latest email attempt can be resolved.",
                    409
                );
            }

            const now = new Date();

            if (
                attempt.status === "SENDING" &&
                now.getTime() - attempt.createdAt.getTime() <
                    STALE_SENDING_MS
            ) {
                throw resolutionError(
                    "Allow at least five minutes for an active send to finish before resolving it.",
                    409
                );
            }

            // An interrupted attempt has no confirmed provider result.
            // Changing SENDING to UNKNOWN also releases its active-send index.
            if (attempt.status === "SENDING") {
                attempt.status = "UNKNOWN";
                attempt.message =
                    "The interrupted send had no confirmed result before manual resolution.";
                attempt.completedAt = now;
            }

            // Preserve the original uncertain result and provider metadata.
            attempt.resolvedAs = outcome;
            attempt.resolvedBy = resolvedBy;
            attempt.resolvedAt = now;
            attempt.resolutionNote = resolutionNote.trim();

            order.emailStatus = outcome;
            order.emailAcceptedAt =
                outcome === "SENT" ? now : null;
            order.operationVersion += 1;

            await attempt.save({ session });
            await order.save({ session });

            result = { order, attempt };
        });

        return result;
    } finally {
        await session.endSession();
    }
};

module.exports = { resolvePurchaseEmail };