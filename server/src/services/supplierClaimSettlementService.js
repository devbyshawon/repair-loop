const mongoose = require("mongoose");

const SupplierClaim = require("../models/SupplierClaim");
const SupplierClaimSettlement = require("../models/SupplierClaimSettlement");
const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseReceipt = require("../models/PurchaseReceipt");
const PurchaseCancellation = require("../models/PurchaseCancellation");
const { applyStockMovement } = require("./stockService");

const settlementError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const requiredText = (value, maximum, label) => {
    if (
        typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > maximum
    ) {
        throw settlementError(
            `Provide ${label} of up to ${maximum} characters.`
        );
    }

    return value.trim();
};

const performSettlement = async (data, type) => {
    const {
        claimId,
        quantity,
        recordedBy,
        operationKey,
        externalReference,
        note,
        occurredAt,
        amountMinor = 0,
    } = data;

    if (!mongoose.isObjectIdOrHexString(claimId)) {
        throw settlementError("Invalid supplier claim ID.");
    }

    if (!mongoose.isObjectIdOrHexString(recordedBy)) {
        throw settlementError(
            "A valid authenticated user is required.",
            401
        );
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        throw settlementError(
            "Settlement quantity must be a positive whole number."
        );
    }

    const submissionKey = requiredText(
        operationKey,
        100,
        "a submission operation key"
    );

    const reference = requiredText(
        externalReference,
        100,
        "a sample return, delivery or credit reference"
    );

    const settlementNote = requiredText(
        note,
        2000,
        "a settlement note"
    );

    if (typeof occurredAt !== "string" || !occurredAt.trim()) {
        throw settlementError("An event date and time are required.");
    }

    const eventDate = new Date(occurredAt);

    if (
        Number.isNaN(eventDate.getTime()) ||
        eventDate.getTime() > Date.now()
    ) {
        throw settlementError(
            "The event date must be valid and not in the future."
        );
    }

    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
        throw settlementError(
            "Credit amount must be a non-negative whole paisa value."
        );
    }

    if (type !== "CREDIT" && amountMinor !== 0) {
        throw settlementError(
            "Only supplier credit can record a credit amount."
        );
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const duplicate = await SupplierClaimSettlement.exists({
                operationKey: submissionKey,
            }).session(session);

            if (duplicate) {
                throw settlementError(
                    "This settlement submission was already recorded.",
                    409
                );
            }

            const claim = await SupplierClaim.findById(claimId)
                .session(session);

            if (!claim) {
                throw settlementError("Supplier claim not found.", 404);
            }

            if (claim.status !== "APPROVED") {
                throw settlementError(
                    "Only an approved claim can receive settlements.",
                    409
                );
            }

            if (
                !claim.decidedAt ||
                eventDate.getTime() < claim.decidedAt.getTime()
            ) {
                throw settlementError(
                    "Settlement date cannot be earlier than the claim decision."
                );
            }

            const counters = [
                claim.quantity,
                claim.returnedQuantity,
                claim.replacementQuantity,
                claim.creditedQuantity,
                claim.creditAmountMinor,
            ];

            if (
                counters.some(
                    (value) =>
                        !Number.isSafeInteger(value) || value < 0
                ) ||
                claim.quantity <= 0 ||
                claim.returnedQuantity > claim.quantity
            ) {
                throw settlementError(
                    "The claim has inconsistent settlement quantities.",
                    409
                );
            }

            const resolvedQuantity =
                claim.replacementQuantity + claim.creditedQuantity;

            if (
                !Number.isSafeInteger(resolvedQuantity) ||
                resolvedQuantity > claim.quantity
            ) {
                throw settlementError(
                    "The claim has inconsistent resolved quantities.",
                    409
                );
            }

            if (type === "RETURN") {
                const remainingReturn =
                    claim.quantity - claim.returnedQuantity;

                if (quantity > remainingReturn) {
                    throw settlementError(
                        `Only ${remainingReturn} units remain available to return.`,
                        409
                    );
                }
            } else {
                if (claim.approvedResolution !== type) {
                    throw settlementError(
                        "This settlement does not match the approved resolution.",
                        409
                    );
                }

                const remainingResolution =
                    claim.quantity - resolvedQuantity;

                if (quantity > remainingResolution) {
                    throw settlementError(
                        `Only ${remainingResolution} units remain available to settle.`,
                        409
                    );
                }

                if (
                    claim.returnRequired &&
                    resolvedQuantity + quantity > claim.returnedQuantity
                ) {
                    throw settlementError(
                        "Record the required defective-item returns before settling these quantities.",
                        409
                    );
                }
            }

            if (type === "CREDIT") {
                if (
                    !Number.isSafeInteger(claim.unitCostMinor) ||
                    claim.unitCostMinor < 0
                ) {
                    throw settlementError(
                        "The claim has an invalid saved unit cost.",
                        409
                    );
                }

                const maximumCredit = claim.unitCostMinor * quantity;
                const totalCredit =
                    claim.creditAmountMinor + amountMinor;

                if (
                    !Number.isSafeInteger(maximumCredit) ||
                    !Number.isSafeInteger(totalCredit) ||
                    amountMinor > maximumCredit
                ) {
                    throw settlementError(
                        "The credit amount exceeds the claimed item value or safe numeric limits."
                    );
                }

                const existingCredit = await SupplierClaimSettlement.exists({
                    claim: claim._id,
                    type: "CREDIT",
                    externalReference: reference,
                }).session(session);

                if (existingCredit) {
                    throw settlementError(
                        "This supplier credit reference was already recorded for the claim.",
                        409
                    );
                }
            }

            const settlementId = new mongoose.Types.ObjectId();

            // Short keys also fit the existing receipt/cancellation schemas.
            const linkedOperationKey = `f11:${settlementId}`;

            let stockMovementId = null;
            let purchaseReceiptId = null;
            let purchaseCancellationId = null;

            if (type !== "RETURN") {
                const order = await PurchaseOrder.findById(
                    claim.purchaseOrder
                ).session(session);

                if (
                    !order ||
                    order.part.toString() !== claim.part.toString() ||
                    order.approvalStatus !== "APPROVED" ||
                    order.emailStatus !== "SENT"
                ) {
                    throw settlementError(
                        "The claim needs a matching approved and sent purchase order.",
                        409
                    );
                }

                if (claim.origin === "DAMAGED_ON_ARRIVAL") {
                    const outstanding =
                        order.orderedQuantity -
                        order.acceptedQuantity -
                        order.cancelledQuantity;

                    if (
                        !Number.isSafeInteger(outstanding) ||
                        quantity > outstanding
                    ) {
                        throw settlementError(
                            "The purchase order no longer has enough outstanding quantity. Review its delivery and cancellation history.",
                            409
                        );
                    }
                }

                const auditReason = (
                    `Supplier claim ${claim.claimNumber}: ` +
                    settlementNote
                ).slice(0, 1000);

                if (type === "REPLACEMENT") {
                    const stockResult = await applyStockMovement(
                        {
                            partId: claim.part,
                            type: "RECEIPT",
                            quantity,
                            reason: auditReason,
                            recordedBy,
                            operationKey: linkedOperationKey,
                            reference: settlementId.toString(),
                        },
                        session
                    );

                    stockMovementId = stockResult.movement._id;

                    if (claim.origin === "DAMAGED_ON_ARRIVAL") {
                        const [receipt] = await PurchaseReceipt.create(
                            [
                                {
                                    purchaseOrder: order._id,
                                    part: claim.part,
                                    acceptedQuantity: quantity,
                                    damagedQuantity: 0,
                                    incorrectQuantity: 0,
                                    shortageQuantity: 0,
                                    reason: auditReason,
                                    receivedAt: eventDate,
                                    recordedBy,
                                    stockMovement: stockMovementId,
                                    operationKey: linkedOperationKey,
                                },
                            ],
                            { session }
                        );

                        purchaseReceiptId = receipt._id;
                        order.acceptedQuantity += quantity;
                    }

                    claim.replacementQuantity += quantity;
                } else {
                    if (claim.origin === "DAMAGED_ON_ARRIVAL") {
                        const [cancellation] =
                            await PurchaseCancellation.create(
                                [
                                    {
                                        purchaseOrder: order._id,
                                        quantity,
                                        reason: auditReason,
                                        cancelledBy: recordedBy,
                                        operationKey: linkedOperationKey,
                                    },
                                ],
                                { session }
                            );

                        purchaseCancellationId = cancellation._id;
                        order.cancelledQuantity += quantity;
                    }

                    claim.creditedQuantity += quantity;
                    claim.creditAmountMinor += amountMinor;
                }

                // Coordinates with ordinary F6 deliveries and cancellations.
                order.operationVersion += 1;
                await order.save({ session });
            } else {
                // These defective items are already outside usable stock.
                claim.returnedQuantity += quantity;
            }

            claim.operationVersion += 1;
            await claim.save({ session });

            const [settlement] = await SupplierClaimSettlement.create(
                [
                    {
                        _id: settlementId,
                        claim: claim._id,
                        type,
                        quantity,
                        amountMinor,
                        externalReference: reference,
                        note: settlementNote,
                        occurredAt: eventDate,
                        stockMovement: stockMovementId,
                        purchaseReceipt: purchaseReceiptId,
                        purchaseCancellation: purchaseCancellationId,
                        recordedBy,
                        operationKey: submissionKey,
                    },
                ],
                { session }
            );

            result = { claim, settlement };
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw settlementError(
                "This settlement or supplier credit reference was already recorded.",
                409
            );
        }

        if (error.name === "VersionError") {
            throw settlementError(
                "The claim or purchase order changed. Refresh its history.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

const recordSupplierClaimReturn = (data) =>
    performSettlement(data, "RETURN");

const recordSupplierClaimReplacement = (data) =>
    performSettlement(data, "REPLACEMENT");

const recordSupplierClaimCredit = (data) =>
    performSettlement(data, "CREDIT");

module.exports = {
    recordSupplierClaimReturn,
    recordSupplierClaimReplacement,
    recordSupplierClaimCredit,
};