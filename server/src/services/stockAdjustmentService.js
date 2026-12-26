const mongoose = require("mongoose");

const Part = require("../models/Part");
const StockMovement = require("../models/StockMovement");
const StockAdjustment = require("../models/StockAdjustment");

const adjustmentError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// Call only after middleware has authorized the reviewer.
const reviewStockAdjustment = async ({
    adjustmentId,
    reviewerId,
    decision,
    reviewReason,
}) => {
    if (
        !mongoose.isObjectIdOrHexString(adjustmentId) ||
        !mongoose.isObjectIdOrHexString(reviewerId)
    ) {
        throw adjustmentError("Invalid adjustment or reviewer ID.");
    }

    if (!["APPROVED", "REJECTED"].includes(decision)) {
        throw adjustmentError("Choose APPROVED or REJECTED.");
    }

    if (
        typeof reviewReason !== "string" ||
        !reviewReason.trim() ||
        reviewReason.trim().length > 1000
    ) {
        throw adjustmentError(
            "Provide a review reason of up to 1000 characters."
        );
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const adjustment = await StockAdjustment.findById(
                adjustmentId
            ).session(session);

            if (!adjustment) {
                throw adjustmentError("Adjustment not found.", 404);
            }

            if (adjustment.status !== "PENDING") {
                throw adjustmentError(
                    "This adjustment has already been reviewed.",
                    409
                );
            }

            if (adjustment.requestedBy.toString() === reviewerId.toString()) {
                throw adjustmentError(
                    "You cannot review your own adjustment request.",
                    403
                );
            }

            adjustment.status = decision;
            adjustment.reviewedBy = reviewerId;
            adjustment.reviewedAt = new Date();
            adjustment.reviewReason = reviewReason.trim();

            if (decision === "APPROVED") {
                const part = await Part.findById(
                    adjustment.part
                ).session(session);

                if (!part) {
                    throw adjustmentError("Part not found.", 404);
                }

                const change =
                    adjustment.direction === "IN"
                        ? adjustment.quantity
                        : -adjustment.quantity;

                const balanceAfter = part.availableQuantity + change;

                if (
                    !Number.isSafeInteger(balanceAfter) ||
                    balanceAfter < 0
                ) {
                    throw adjustmentError(
                        "The adjustment would produce an invalid or negative stock balance.",
                        409
                    );
                }

                part.availableQuantity = balanceAfter;
                await part.save({ session });

                const [movement] = await StockMovement.create(
                    [
                        {
                            part: part._id,
                            type: `ADJUSTMENT_${adjustment.direction}`,
                            quantity: adjustment.quantity,
                            balanceAfter,
                            reason: adjustment.reason,
                            recordedBy: adjustment.requestedBy,
                            approvedBy: reviewerId,
                            reference: adjustment._id.toString(),
                            operationKey: `adjustment:${adjustment._id}`,
                        },
                    ],
                    { session }
                );

                adjustment.movement = movement._id;
            }

            await adjustment.save({ session });
            result = adjustment;
        });

        return result;
    } finally {
        await session.endSession();
    }
};

module.exports = { reviewStockAdjustment };