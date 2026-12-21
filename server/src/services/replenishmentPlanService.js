const mongoose = require("mongoose");

const ReplenishmentPlan = require("../models/ReplenishmentPlan");

const {
    readSuggestions,
} = require("./replenishmentSuggestionService");

const {
    planningError,
    requireWholeNumber,
} = require("../utils/replenishmentUtils");

const checkedUserId = (value) => {
    if (!mongoose.isObjectIdOrHexString(value)) {
        throw planningError("A valid authenticated user is required.", 401);
    }
};

const checkedText = (
    value,
    label,
    maximum,
    required = true
) => {
    if (value === undefined && !required) {
        return "";
    }

    if (
        typeof value !== "string" ||
        (required && !value.trim()) ||
        value.trim().length > maximum
    ) {
        throw planningError(
            `${label} must contain ${required ? "1" : "0"} to ${maximum} characters.`
        );
    }

    return value.trim();
};

const handleConflict = (error) => {
    if (error.code === 11000 || error.name === "VersionError") {
        throw planningError(
            "This operation was already recorded or the plan changed. Refresh and check.",
            409
        );
    }

    throw error;
};

const createReplenishmentPlan = async ({
    title,
    note,
    items,
    createdBy,
    operationKey,
}) => {
    checkedUserId(createdBy);

    const cleanTitle = checkedText(title, "Title", 150);
    const cleanNote = checkedText(note, "Note", 1000, false);
    const cleanKey = checkedText(
        operationKey,
        "Operation key",
        100
    );

    if (
        !Array.isArray(items) ||
        items.length < 1 ||
        items.length > 100
    ) {
        throw planningError("A plan must contain 1 to 100 parts.");
    }

    const checkedItems = items.map((item) => {
        if (!item || typeof item !== "object") {
            throw planningError("Invalid plan item.");
        }

        requireWholeNumber(
            item.plannedQuantity,
            "Planned quantity"
        );

        return {
            partId: item.partId,
            targetLevel: item.targetLevel,
            plannedQuantity: item.plannedQuantity,
            adjustmentReason: checkedText(
                item.adjustmentReason,
                "Adjustment reason",
                1000,
                false
            ),
        };
    });

    if (!checkedItems.some((item) => item.plannedQuantity > 0)) {
        throw planningError(
            "Include at least one positive planned quantity."
        );
    }

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            // Recalculate from database records.
            // Never trust stock or suggested quantities sent by a client.
            const snapshot = await readSuggestions(
                checkedItems.map((item) => ({
                    partId: item.partId,
                    targetLevel: item.targetLevel,
                })),
                session
            );

            const planItems = snapshot.items.map((suggestion, index) => {
                const input = checkedItems[index];

                if (
                    input.plannedQuantity !==
                        suggestion.suggestedQuantity &&
                    !input.adjustmentReason
                ) {
                    throw planningError(
                        `Provide an adjustment reason for ${suggestion.partName}. The current suggestion is ${suggestion.suggestedQuantity}.`,
                        409
                    );
                }

                return {
                    part: suggestion.partId,
                    partCode: suggestion.partCode,
                    partName: suggestion.partName,
                    targetLevel: suggestion.targetLevel,
                    availableQuantity: suggestion.availableQuantity,
                    recentConsumption: suggestion.recentConsumption,
                    alreadyOrderedQuantity:
                        suggestion.alreadyOrderedQuantity,
                    suggestedQuantity: suggestion.suggestedQuantity,
                    plannedQuantity: input.plannedQuantity,
                    adjustmentReason: input.adjustmentReason,
                };
            });

            const [plan] = await ReplenishmentPlan.create(
                [
                    {
                        title: cleanTitle,
                        note: cleanNote,
                        items: planItems,
                        usageFrom: snapshot.usageFrom,
                        snapshotAt: snapshot.snapshotAt,
                        createdBy,
                        operationKey: cleanKey,
                    },
                ],
                { session }
            );

            result = plan;
        });

        return result;
    } catch (error) {
        return handleConflict(error);
    } finally {
        await session.endSession();
    }
};

const reviewReplenishmentPlan = async ({
    planId,
    reviewerId,
    decision,
    reviewReason,
}) => {
    checkedUserId(reviewerId);

    if (!mongoose.isObjectIdOrHexString(planId)) {
        throw planningError("Invalid replenishment plan ID.");
    }

    if (!["APPROVED", "REJECTED"].includes(decision)) {
        throw planningError("Decision must be APPROVED or REJECTED.");
    }

    const cleanReason = checkedText(
        reviewReason,
        "Review reason",
        1000
    );

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const plan = await ReplenishmentPlan.findById(planId)
                .session(session);

            if (!plan) {
                throw planningError(
                    "Replenishment plan not found.",
                    404
                );
            }

            if (plan.status !== "PENDING") {
                throw planningError(
                    "This plan has already been reviewed.",
                    409
                );
            }

            // Follow the same separation of duties as F6.
            if (String(plan.createdBy) === String(reviewerId)) {
                throw planningError(
                    "You cannot review your own replenishment plan.",
                    403
                );
            }

            plan.status = decision;
            plan.reviewedBy = reviewerId;
            plan.reviewedAt = new Date();
            plan.reviewReason = cleanReason;
            plan.operationVersion += 1;

            await plan.save({ session });
            result = plan;
        });

        return result;
    } catch (error) {
        return handleConflict(error);
    } finally {
        await session.endSession();
    }
};

module.exports = {
    createReplenishmentPlan,
    reviewReplenishmentPlan,
};