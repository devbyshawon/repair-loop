const mongoose = require("mongoose");

const SupplierClaim = require("../models/SupplierClaim");
const PurchaseReceipt = require("../models/PurchaseReceipt");
const PurchaseOrder = require("../models/PurchaseOrder");
const Part = require("../models/Part");
const { applyStockMovement } = require("./stockService");

const claimError = (message, statusCode = 400) => {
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
        throw claimError(
            `Provide ${label} of up to ${maximum} characters.`
        );
    }

    return value.trim();
};

const createSupplierClaim = async ({
    receiptId,
    origin,
    quantity,
    defectDescription,
    evidenceNote,
    requestedResolution,
    createdBy,
    operationKey,
}) => {
    if (!mongoose.isObjectIdOrHexString(receiptId)) {
        throw claimError("Invalid purchase receipt ID.");
    }

    if (!mongoose.isObjectIdOrHexString(createdBy)) {
        throw claimError("A valid authenticated user is required.", 401);
    }

    if (!["ACCEPTED_STOCK", "DAMAGED_ON_ARRIVAL"].includes(origin)) {
        throw claimError("Choose a valid defective-part origin.");
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        throw claimError(
            "Claim quantity must be a positive whole number."
        );
    }

    if (!["REPLACEMENT", "CREDIT"].includes(requestedResolution)) {
        throw claimError("Choose replacement or supplier credit.");
    }

    const description = requiredText(
        defectDescription,
        2000,
        "a defect description"
    );

    const evidence = requiredText(
        evidenceNote,
        2000,
        "supporting evidence notes"
    );

    const submissionKey = requiredText(
        operationKey,
        100,
        "a submission operation key"
    );

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const duplicate = await SupplierClaim.exists({
                operationKey: submissionKey,
            }).session(session);

            if (duplicate) {
                throw claimError(
                    "This claim submission was already recorded.",
                    409
                );
            }

            const receipt = await PurchaseReceipt.findById(receiptId)
                .session(session);

            if (!receipt) {
                throw claimError("Purchase receipt not found.", 404);
            }

            /*
             * Updating the shared order coordinates simultaneous claims.
             * On a transaction retry, the claimed quantities are read again.
             * Original receipt and order quantities remain unchanged.
             */
            const order = await PurchaseOrder.findOneAndUpdate(
                {
                    _id: receipt.purchaseOrder,
                    part: receipt.part,
                    approvalStatus: "APPROVED",
                    emailStatus: "SENT",
                },
                {
                    $inc: { operationVersion: 1 },
                },
                {
                    session,
                    returnDocument: "after",
                }
            );

            if (!order) {
                throw claimError(
                    "The receipt must belong to a matching approved and sent purchase order.",
                    409
                );
            }

            const partExists = await Part.exists({
                _id: receipt.part,
            }).session(session);

            if (!partExists) {
                throw claimError("The inventory part was not found.", 404);
            }

            const receiptQuantity =
                origin === "ACCEPTED_STOCK"
                    ? receipt.acceptedQuantity
                    : receipt.damagedQuantity;

            if (
                !Number.isSafeInteger(receiptQuantity) ||
                receiptQuantity < 0
            ) {
                throw claimError(
                    "The purchase receipt has inconsistent quantities.",
                    409
                );
            }

            /*
             * Claims continue to count after rejection or closure.
             * Changing status must not allow the same original items
             * to be claimed again.
             */
            const previousClaims = await SupplierClaim.find({
                purchaseReceipt: receipt._id,
                origin,
            })
                .select("quantity")
                .session(session)
                .lean();

            let claimedQuantity = 0;

            for (const claim of previousClaims) {
                if (
                    !Number.isSafeInteger(claim.quantity) ||
                    claim.quantity <= 0
                ) {
                    throw claimError(
                        "An existing claim has an inconsistent quantity.",
                        409
                    );
                }

                claimedQuantity += claim.quantity;

                if (!Number.isSafeInteger(claimedQuantity)) {
                    throw claimError(
                        "The total claimed quantity is invalid.",
                        409
                    );
                }
            }

            const remainingQuantity = Math.max(
                0,
                receiptQuantity - claimedQuantity
            );

            if (quantity > remainingQuantity) {
                throw claimError(
                    `Only ${remainingQuantity} units remain claimable for this receipt and origin.`,
                    409
                );
            }

            const claimId = new mongoose.Types.ObjectId();
            let quarantineMovement = null;

            if (origin === "ACCEPTED_STOCK") {
                const stockResult = await applyStockMovement(
                    {
                        partId: receipt.part,
                        type: "DAMAGE",
                        quantity,
                        reason: (
                            `Supplier claim: separate defective stock. ` +
                            description
                        ).slice(0, 1000),
                        recordedBy: createdBy,
                        operationKey:
                            `supplier-claim:${submissionKey}`,
                        reference: claimId.toString(),
                    },
                    session
                );

                quarantineMovement = stockResult.movement._id;
            }

            const [claim] = await SupplierClaim.create(
                [
                    {
                        _id: claimId,
                        purchaseReceipt: receipt._id,
                        purchaseOrder: order._id,
                        part: receipt.part,
                        supplierName: order.selectedOffer.supplierName,
                        offerReference: order.selectedOffer.reference,
                        warrantyTerms: order.selectedOffer.warrantyTerms,
                        unitCostMinor: order.selectedOffer.unitCostMinor,
                        origin,
                        quantity,
                        defectDescription: description,
                        evidenceNote: evidence,
                        requestedResolution,
                        quarantineMovement,
                        createdBy,
                        operationKey: submissionKey,
                    },
                ],
                { session }
            );

            result = claim;
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw claimError(
                "This claim or stock operation was already recorded.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

module.exports = { createSupplierClaim };