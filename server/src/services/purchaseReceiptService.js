const mongoose = require("mongoose");

const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseReceipt = require("../models/PurchaseReceipt");
const { applyStockMovement } = require("./stockService");

const receiptError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const recordPurchaseReceipt = async ({
    orderId,
    recordedBy,
    acceptedQuantity = 0,
    damagedQuantity = 0,
    incorrectQuantity = 0,
    shortageQuantity = 0,
    reason,
    receivedAt,
    operationKey,
}) => {
    if (!mongoose.isObjectIdOrHexString(orderId)) {
        throw receiptError("Invalid purchase order ID.");
    }

    if (!mongoose.isObjectIdOrHexString(recordedBy)) {
        throw receiptError("A valid authenticated user is required.", 401);
    }

    const quantities = [
        acceptedQuantity,
        damagedQuantity,
        incorrectQuantity,
        shortageQuantity,
    ];

    if (
        quantities.some(
            (quantity) =>
                !Number.isSafeInteger(quantity) || quantity < 0
        )
    ) {
        throw receiptError(
            "Delivery quantities must be non-negative whole numbers."
        );
    }

    const reportedQuantity = quantities.reduce(
        (total, quantity) => total + quantity,
        0
    );

    if (
        !Number.isSafeInteger(reportedQuantity) ||
        reportedQuantity <= 0
    ) {
        throw receiptError("Record at least one delivery quantity.");
    }

    if (
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.trim().length > 1000
    ) {
        throw receiptError("Provide a reason of up to 1000 characters.");
    }

    if (
        typeof operationKey !== "string" ||
        !operationKey.trim() ||
        operationKey.trim().length > 100
    ) {
        throw receiptError("A submission operation key is required.");
    }

    if (typeof receivedAt !== "string" || !receivedAt.trim()) {
        throw receiptError("A delivery date and time are required.");
    }

    const deliveryDate = new Date(receivedAt);

    if (
        Number.isNaN(deliveryDate.getTime()) ||
        deliveryDate.getTime() > Date.now()
    ) {
        throw receiptError("Delivery date must be valid and not in the future.");
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const previousReceipt = await PurchaseReceipt.exists({
                operationKey: operationKey.trim(),
            }).session(session);

            if (previousReceipt) {
                throw receiptError(
                    "This delivery submission was already recorded.",
                    409
                );
            }

            const order = await PurchaseOrder.findById(orderId)
                .session(session);

            if (!order) {
                throw receiptError("Purchase order not found.", 404);
            }

            if (order.approvalStatus !== "APPROVED") {
                throw receiptError(
                    "Only approved orders can receive deliveries.",
                    409
                );
            }

            if (order.emailStatus !== "SENT") {
                throw receiptError(
                    "Send the approved purchase order before recording deliveries.",
                    409
                );
            }

            if (deliveryDate.getTime() < order.createdAt.getTime()) {
                throw receiptError(
                    "Delivery date cannot be earlier than the order."
                );
            }

            const outstandingQuantity =
                order.orderedQuantity -
                order.acceptedQuantity -
                order.cancelledQuantity;

            if (outstandingQuantity <= 0) {
                throw receiptError(
                    "This order has no outstanding quantity.",
                    409
                );
            }

            if (reportedQuantity > outstandingQuantity) {
                throw receiptError(
                    `Reported quantities exceed the outstanding quantity of ${outstandingQuantity}.`,
                    409
                );
            }

            const receiptId = new mongoose.Types.ObjectId();
            let movementId = null;

            if (acceptedQuantity > 0) {
                const stockResult = await applyStockMovement(
                    {
                        partId: order.part,
                        type: "RECEIPT",
                        quantity: acceptedQuantity,
                        reason: (
                            `Purchase order ${order.orderNumber}: ` +
                            reason.trim()
                        ).slice(0, 1000),
                        recordedBy,
                        operationKey:
                            `purchase-receipt:${operationKey.trim()}`,
                        reference: receiptId.toString(),
                    },
                    session
                );

                movementId = stockResult.movement._id;
            }

            const [receipt] = await PurchaseReceipt.create(
                [
                    {
                        _id: receiptId,
                        purchaseOrder: order._id,
                        part: order.part,
                        acceptedQuantity,
                        damagedQuantity,
                        incorrectQuantity,
                        shortageQuantity,
                        reason: reason.trim(),
                        receivedAt: deliveryDate,
                        recordedBy,
                        stockMovement: movementId,
                        operationKey: operationKey.trim(),
                    },
                ],
                { session }
            );

            order.acceptedQuantity += acceptedQuantity;
            order.operationVersion += 1;

            await order.save({ session });

            result = { order, receipt };
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw receiptError(
                "This delivery submission was already recorded.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

module.exports = { recordPurchaseReceipt };