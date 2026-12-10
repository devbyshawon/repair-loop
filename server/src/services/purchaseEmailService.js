const mongoose = require("mongoose");

const Part = require("../models/Part");
const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseEmailAttempt = require("../models/PurchaseEmailAttempt");

const {
    getPurchaseMailConfig,
    sendPurchaseOrderEmail,
} = require("./purchaseMailService");

const emailError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const sendPurchaseOrder = async ({
    orderId,
    requestedBy,
    operationKey,
}) => {
    if (!mongoose.isObjectIdOrHexString(orderId)) {
        throw emailError("Invalid purchase order ID.");
    }

    if (!mongoose.isObjectIdOrHexString(requestedBy)) {
        throw emailError("A valid authenticated user is required.", 401);
    }

    if (
        typeof operationKey !== "string" ||
        !operationKey.trim() ||
        operationKey.trim().length > 100
    ) {
        throw emailError("A submission operation key is required.");
    }

    // Validate configuration before marking an order as sending.
    const config = getPurchaseMailConfig();
    const session = await mongoose.startSession();

    let claimed;

    try {
        await session.withTransaction(async () => {
            const previousAttempt = await PurchaseEmailAttempt.exists({
                operationKey: operationKey.trim(),
            }).session(session);

            if (previousAttempt) {
                throw emailError(
                    "This send submission was already recorded. Refresh the order.",
                    409
                );
            }

            const order = await PurchaseOrder.findById(orderId)
                .session(session);

            if (!order) {
                throw emailError("Purchase order not found.", 404);
            }

            if (order.approvalStatus !== "APPROVED") {
                throw emailError(
                    "The manager must approve this order before sending.",
                    409
                );
            }

            if (!["NOT_SENT", "FAILED"].includes(order.emailStatus)) {
                throw emailError(
                    "This order is already sent, sending, or awaiting confirmation.",
                    409
                );
            }

            if (order.cancelledQuantity > 0) {
                throw emailError(
                    "This order has cancelled quantities and cannot be sent as originally approved.",
                    409
                );
            }

            const part = await Part.findById(order.part)
                .select("_id partCode name")
                .session(session)
                .lean();

            if (!part) {
                throw emailError("The inventory part was not found.", 404);
            }

            const [attempt] = await PurchaseEmailAttempt.create(
                [
                    {
                        purchaseOrder: order._id,
                        requestedBy,
                        operationKey: operationKey.trim(),
                        recipient: config.to,
                        sender: config.from,
                        status: "SENDING",
                    },
                ],
                { session }
            );

            order.emailStatus = "SENDING";
            order.operationVersion += 1;

            await order.save({ session });

            claimed = {
                order: order.toObject(),
                part,
                attemptId: attempt._id,
            };
        });
    } catch (error) {
        if (error.code === 11000) {
            throw emailError(
                "A matching send submission or active attempt already exists.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }

    // External API calls must happen outside database transactions:
    // MongoDB may retry a transaction callback.
    const sendingResult = await sendPurchaseOrderEmail({
        order: claimed.order,
        part: claimed.part,
        attemptId: claimed.attemptId,
        config,
    });

    const completionSession = await mongoose.startSession();

    try {
        let result;

        await completionSession.withTransaction(async () => {
            const order = await PurchaseOrder.findById(orderId)
                .session(completionSession);

            const attempt = await PurchaseEmailAttempt.findById(
                claimed.attemptId
            ).session(completionSession);

            if (
                !order ||
                !attempt ||
                order.emailStatus !== "SENDING" ||
                attempt.status !== "SENDING"
            ) {
                throw emailError(
                    "The email attempt state changed. Refresh the order.",
                    409
                );
            }

            const completedAt = new Date();

            attempt.status = sendingResult.status;
            attempt.httpStatus = sendingResult.httpStatus;
            attempt.providerMessageId =
                sendingResult.providerMessageId.slice(0, 500);
            attempt.message = sendingResult.message;
            attempt.completedAt = completedAt;

            order.emailStatus = sendingResult.status;
            order.emailAcceptedAt =
                sendingResult.status === "SENT" ? completedAt : null;
            order.operationVersion += 1;

            await attempt.save({ session: completionSession });
            await order.save({ session: completionSession });

            result = { order, attempt };
        });

        return result;
    } catch (error) {
        if (error.statusCode) {
            throw error;
        }

        throw emailError(
            "The sending result could not be saved. Check the order and SendGrid activity before another attempt.",
            503
        );
    } finally {
        await completionSession.endSession();
    }
};

module.exports = { sendPurchaseOrder };