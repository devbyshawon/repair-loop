const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseCancellation = require("../models/PurchaseCancellation");

const cancellationError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const cancelOutstandingQuantity = async ({
    orderId,
    quantity,
    reason,
    cancelledBy,
    operationKey,
}) => {
    if (!mongoose.isObjectIdOrHexString(orderId)) {
        throw cancellationError("Invalid purchase order ID.");
    }

    if (!mongoose.isObjectIdOrHexString(cancelledBy)) {
        throw cancellationError(
            "A valid authenticated user is required.",
            401
        );
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        throw cancellationError(
            "Cancellation quantity must be a positive whole number."
        );
    }

    if (
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.trim().length > 1000
    ) {
        throw cancellationError(
            "Provide a cancellation reason of up to 1000 characters."
        );
    }

    if (
        typeof operationKey !== "string" ||
        !operationKey.trim() ||
        operationKey.trim().length > 100
    ) {
        throw cancellationError("A submission operation key is required.");
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const existing = await PurchaseCancellation.exists({
                operationKey: operationKey.trim(),
            }).session(session);

            if (existing) {
                throw cancellationError(
                    "This cancellation was already recorded.",
                    409
                );
            }

            const order = await PurchaseOrder.findById(orderId)
                .session(session);

            if (!order) {
                throw cancellationError("Purchase order not found.", 404);
            }

            if (order.approvalStatus !== "APPROVED") {
                throw cancellationError(
                    "Only approved orders can have outstanding quantities cancelled.",
                    409
                );
            }

            if (["SENDING", "UNKNOWN"].includes(order.emailStatus)) {
                throw cancellationError(
                    "Resolve the current email attempt before cancelling quantities.",
                    409
                );
            }

            const outstanding =
                order.orderedQuantity -
                order.acceptedQuantity -
                order.cancelledQuantity;

            if (quantity > outstanding) {
                throw cancellationError(
                    `Only ${outstanding} units remain outstanding.`,
                    409
                );
            }

            const [cancellation] = await PurchaseCancellation.create(
                [
                    {
                        purchaseOrder: order._id,
                        quantity,
                        reason: reason.trim(),
                        cancelledBy,
                        operationKey: operationKey.trim(),
                    },
                ],
                { session }
            );

            order.cancelledQuantity += quantity;
            order.operationVersion += 1;

            await order.save({ session });

            result = { order, cancellation };
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw cancellationError(
                "This cancellation was already recorded.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

module.exports = { cancelOutstandingQuantity };