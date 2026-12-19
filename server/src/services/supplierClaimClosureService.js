const mongoose = require("mongoose");

const SupplierClaim = require("../models/SupplierClaim");
const SupplierClaimEvent = require("../models/SupplierClaimEvent");
const Settlement = require("../models/SupplierClaimSettlement");

const closureError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const closeSupplierClaim = async ({
    claimId,
    recordedBy,
    note,
    operationKey,
}) => {
    if (!mongoose.isObjectIdOrHexString(claimId)) {
        throw closureError("Invalid supplier claim ID.");
    }

    if (!mongoose.isObjectIdOrHexString(recordedBy)) {
        throw closureError(
            "A valid authenticated user is required.",
            401
        );
    }

    if (
        typeof note !== "string" ||
        !note.trim() ||
        note.trim().length > 2000
    ) {
        throw closureError(
            "Provide a final outcome and disposition note of up to 2000 characters."
        );
    }

    if (
        typeof operationKey !== "string" ||
        !operationKey.trim() ||
        operationKey.trim().length > 100
    ) {
        throw closureError("A submission operation key is required.");
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const duplicate = await SupplierClaimEvent.exists({
                operationKey: operationKey.trim(),
            }).session(session);

            if (duplicate) {
                throw closureError(
                    "This claim action was already recorded.",
                    409
                );
            }

            const claim = await SupplierClaim.findById(claimId)
                .session(session);

            if (!claim) {
                throw closureError("Supplier claim not found.", 404);
            }

            if (!["APPROVED", "REJECTED"].includes(claim.status)) {
                throw closureError(
                    "Only an approved or rejected claim can be closed.",
                    409
                );
            }

            /*
             * Reconcile the summary counters with the actual immutable
             * settlement records before closing.
             */
            const settlements = await Settlement.find({
                claim: claim._id,
            })
                .select("type quantity amountMinor")
                .session(session)
                .lean();

            const totals = {
                RETURN: 0,
                REPLACEMENT: 0,
                CREDIT: 0,
                amountMinor: 0,
            };

            for (const settlement of settlements) {
                if (
                    !["RETURN", "REPLACEMENT", "CREDIT"].includes(
                        settlement.type
                    ) ||
                    !Number.isSafeInteger(settlement.quantity) ||
                    settlement.quantity <= 0 ||
                    !Number.isSafeInteger(settlement.amountMinor) ||
                    settlement.amountMinor < 0 ||
                    (
                        settlement.type !== "CREDIT" &&
                        settlement.amountMinor !== 0
                    )
                ) {
                    throw closureError(
                        "A settlement record is inconsistent.",
                        409
                    );
                }

                totals[settlement.type] += settlement.quantity;
                totals.amountMinor += settlement.amountMinor;

                if (
                    Object.values(totals).some(
                        (value) => !Number.isSafeInteger(value)
                    )
                ) {
                    throw closureError(
                        "Settlement totals exceed safe numeric limits.",
                        409
                    );
                }
            }

            if (
                totals.RETURN !== claim.returnedQuantity ||
                totals.REPLACEMENT !== claim.replacementQuantity ||
                totals.CREDIT !== claim.creditedQuantity ||
                totals.amountMinor !== claim.creditAmountMinor
            ) {
                throw closureError(
                    "Claim totals do not match the settlement history.",
                    409
                );
            }

            if (
                !Number.isSafeInteger(claim.quantity) ||
                claim.quantity <= 0 ||
                totals.RETURN > claim.quantity ||
                !Number.isSafeInteger(
                    totals.REPLACEMENT + totals.CREDIT
                ) ||
                totals.REPLACEMENT + totals.CREDIT > claim.quantity
            ) {
                throw closureError(
                    "The claim has inconsistent quantities.",
                    409
                );
            }

            if (claim.status === "APPROVED") {
                const replacementComplete =
                    claim.approvedResolution === "REPLACEMENT" &&
                    totals.REPLACEMENT === claim.quantity &&
                    totals.CREDIT === 0;

                const creditComplete =
                    claim.approvedResolution === "CREDIT" &&
                    totals.CREDIT === claim.quantity &&
                    totals.REPLACEMENT === 0;

                if (!replacementComplete && !creditComplete) {
                    throw closureError(
                        "Record the full approved replacement or credit before closing.",
                        409
                    );
                }

                if (
                    claim.returnRequired &&
                    totals.RETURN !== claim.quantity
                ) {
                    throw closureError(
                        "Complete all required returns before closing.",
                        409
                    );
                }
            } else if (settlements.length > 0) {
                throw closureError(
                    "A rejected claim cannot contain approved settlement records.",
                    409
                );
            }

            const previousStatus = claim.status;

            claim.status = "CLOSED";
            claim.closureNote = note.trim();
            claim.closedBy = recordedBy;
            claim.closedAt = new Date();
            claim.operationVersion += 1;

            await claim.save({ session });

            const [event] = await SupplierClaimEvent.create(
                [
                    {
                        claim: claim._id,
                        type: "CLOSED",
                        previousStatus,
                        nextStatus: "CLOSED",
                        note: note.trim(),
                        approvedResolution: claim.approvedResolution,
                        returnRequired: claim.returnRequired,
                        recordedBy,
                        operationKey: operationKey.trim(),
                    },
                ],
                { session }
            );

            // Closure does not restore or remove inventory.
            result = { claim, event };
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw closureError(
                "This claim action was already recorded.",
                409
            );
        }

        if (error.name === "VersionError") {
            throw closureError(
                "The claim changed. Refresh its history before continuing.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

module.exports = { closeSupplierClaim };