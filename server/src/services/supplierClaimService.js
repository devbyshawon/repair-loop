const mongoose = require("mongoose");

const SupplierClaim = require("../models/SupplierClaim");
const PurchaseReceipt = require("../models/PurchaseReceipt");
const PurchaseOrder = require("../models/PurchaseOrder");
const Part = require("../models/Part");
const { applyStockMovement } = require("./stockService");
const SupplierClaimEvent = require("../models/SupplierClaimEvent");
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

const performClaimAction = async (data, actionType) => {
    const {
        claimId,
        recordedBy,
        note,
        operationKey,
        decision,
        approvedResolution,
        returnRequired,
    } = data;

    if (!mongoose.isObjectIdOrHexString(claimId)) {
        throw claimError("Invalid supplier claim ID.");
    }

    if (!mongoose.isObjectIdOrHexString(recordedBy)) {
        throw claimError("A valid authenticated user is required.", 401);
    }

    const actionNote = requiredText(
        note,
        2000,
        "an action note or sample supplier response"
    );

    const submissionKey = requiredText(
        operationKey,
        100,
        "a submission operation key"
    );

    if (actionType === "DECISION") {
        if (!["APPROVED", "REJECTED"].includes(decision)) {
            throw claimError("Decision must be APPROVED or REJECTED.");
        }

        if (decision === "APPROVED") {
            if (!["REPLACEMENT", "CREDIT"].includes(approvedResolution)) {
                throw claimError(
                    "Choose the approved replacement or credit resolution."
                );
            }

            if (typeof returnRequired !== "boolean") {
                throw claimError(
                    "Specify whether the defective items must be returned."
                );
            }
        } else if (
            (approvedResolution !== undefined && approvedResolution !== "") ||
            (returnRequired !== undefined && returnRequired !== false)
        ) {
            throw claimError(
                "A rejected claim cannot approve a resolution or require a return."
            );
        }
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const duplicate = await SupplierClaimEvent.exists({
                operationKey: submissionKey,
            }).session(session);

            if (duplicate) {
                throw claimError(
                    "This claim action was already recorded.",
                    409
                );
            }

            const claim = await SupplierClaim.findById(claimId)
                .session(session);

            if (!claim) {
                throw claimError("Supplier claim not found.", 404);
            }

            const previousStatus = claim.status;

            if (actionType === "SUBMITTED") {
                if (claim.status !== "OPEN") {
                    throw claimError(
                        "Only an open claim can be submitted.",
                        409
                    );
                }

                claim.status = "SUBMITTED";
                claim.submittedBy = recordedBy;
                claim.submittedAt = new Date();
            } else if (actionType === "SUPPLIER_RESPONSE") {
                if (claim.status !== "SUBMITTED") {
                    throw claimError(
                        "Supplier responses can only be recorded for a submitted claim.",
                        409
                    );
                }

                // Every response is retained in the event history.
                claim.supplierResponse = actionNote;
            } else if (actionType === "DECISION") {
                if (claim.status !== "SUBMITTED") {
                    throw claimError(
                        "Only a submitted claim can receive a decision.",
                        409
                    );
                }

                if (!claim.supplierResponse?.trim()) {
                    throw claimError(
                        "Record the sample supplier response before the decision.",
                        409
                    );
                }

                claim.status = decision;
                claim.decisionNote = actionNote;
                claim.decidedBy = recordedBy;
                claim.decidedAt = new Date();

                claim.approvedResolution =
                    decision === "APPROVED" ? approvedResolution : "";

                claim.returnRequired =
                    decision === "APPROVED" ? returnRequired : false;
            } else {
                throw claimError("Unsupported supplier claim action.", 500);
            }

            claim.operationVersion += 1;

            await claim.save({ session });

            const [event] = await SupplierClaimEvent.create(
                [
                    {
                        claim: claim._id,
                        type: actionType,
                        previousStatus,
                        nextStatus: claim.status,
                        note: actionNote,
                        approvedResolution: claim.approvedResolution,
                        returnRequired: claim.returnRequired,
                        recordedBy,
                        operationKey: submissionKey,
                    },
                ],
                { session }
            );

            result = { claim, event };
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw claimError(
                "This claim action was already recorded.",
                409
            );
        }

        if (error.name === "VersionError") {
            throw claimError(
                "The claim changed during this operation. Refresh its history.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

const submitSupplierClaim = (data) =>
    performClaimAction(data, "SUBMITTED");

const recordSupplierClaimResponse = (data) =>
    performClaimAction(data, "SUPPLIER_RESPONSE");

const decideSupplierClaim = (data) =>
    performClaimAction(data, "DECISION");

module.exports = {
    createSupplierClaim,
    submitSupplierClaim,
    recordSupplierClaimResponse,
    decideSupplierClaim,
};