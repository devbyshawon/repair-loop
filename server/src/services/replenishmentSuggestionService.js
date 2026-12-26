const mongoose = require("mongoose");

const Part = require("../models/Part");
const StockMovement = require("../models/StockMovement");
const PurchaseOrder = require("../models/PurchaseOrder");

const {
    planningError,
    requireWholeNumber,
    calculateReplenishment,
} = require("../utils/replenishmentUtils");

const addQuantity = (current, quantity, label) => {
    requireWholeNumber(quantity, label);

    const total = current + quantity;

    if (!Number.isSafeInteger(total)) {
        throw planningError(`${label} is too large.`, 409);
    }

    return total;
};

const validateTargets = (targets) => {
    if (
        !Array.isArray(targets) ||
        targets.length < 1 ||
        targets.length > 100
    ) {
        throw planningError("Select between 1 and 100 parts.");
    }

    const seen = new Set();

    return targets.map((target) => {
        if (
            !target ||
            !mongoose.isObjectIdOrHexString(target.partId)
        ) {
            throw planningError("Each item needs a valid part ID.");
        }

        const partId = String(target.partId).toLowerCase();

        if (seen.has(partId)) {
            throw planningError("Select each part only once.");
        }

        seen.add(partId);
        requireWholeNumber(target.targetLevel, "Target level");

        return {
            partId,
            targetLevel: target.targetLevel,
        };
    });
};

// Also used inside the plan-creation transaction.
// All queries run sequentially because they share one session.
const readSuggestions = async (targets, session) => {
    const checkedTargets = validateTargets(targets);
    const partIds = checkedTargets.map((item) => item.partId);

    const snapshotAt = new Date();
    const usageFrom = new Date(
        snapshotAt.getTime() - 30 * 24 * 60 * 60 * 1000
    );

    const parts = await Part.find({
        _id: { $in: partIds },
    })
        .select(
            "partCode name compatibleModels reorderLevel availableQuantity"
        )
        .session(session)
        .lean();

    if (parts.length !== partIds.length) {
        throw planningError(
            "One or more selected parts no longer exist.",
            404
        );
    }

    const movements = await StockMovement.find({
        part: { $in: partIds },
        type: "REPAIR_ISSUE",
        createdAt: {
            $gte: usageFrom,
            $lte: snapshotAt,
        },
    })
        .select("part quantity")
        .session(session)
        .lean();

    // Pending orders reserve purchasing quantities too.
    // They remain separate from approved orders in the result.
    // Rejected orders do not count.
    const orders = await PurchaseOrder.find({
        part: { $in: partIds },
        approvalStatus: { $in: ["PENDING", "APPROVED"] },
    })
        .select(
            "part approvalStatus orderedQuantity acceptedQuantity cancelledQuantity"
        )
        .session(session)
        .lean();

    const consumptionByPart = new Map();
    const approvedByPart = new Map();
    const pendingByPart = new Map();

    for (const movement of movements) {
        const key = String(movement.part);

        consumptionByPart.set(
            key,
            addQuantity(
                consumptionByPart.get(key) || 0,
                movement.quantity,
                "Recorded repair consumption"
            )
        );
    }

    for (const order of orders) {
        requireWholeNumber(order.orderedQuantity, "Ordered quantity");
        requireWholeNumber(order.acceptedQuantity, "Accepted quantity");
        requireWholeNumber(
            order.cancelledQuantity,
            "Cancelled quantity"
        );

        const accountedQuantity = addQuantity(
            order.acceptedQuantity,
            order.cancelledQuantity,
            "Accepted and cancelled quantity"
        );

        if (accountedQuantity > order.orderedQuantity) {
            throw planningError(
                "A purchase order has inconsistent quantities.",
                409
            );
        }

        const outstandingQuantity =
            order.orderedQuantity - accountedQuantity;

        const key = String(order.part);
        const quantities =
            order.approvalStatus === "APPROVED"
                ? approvedByPart
                : pendingByPart;

        quantities.set(
            key,
            addQuantity(
                quantities.get(key) || 0,
                outstandingQuantity,
                "Outstanding purchase quantity"
            )
        );
    }

    const partsById = new Map(
        parts.map((part) => [String(part._id), part])
    );

    const items = checkedTargets.map((target) => {
        const part = partsById.get(target.partId);

        const approvedOutstandingQuantity =
            approvedByPart.get(target.partId) || 0;

        const pendingOutstandingQuantity =
            pendingByPart.get(target.partId) || 0;

        const alreadyOrderedQuantity = addQuantity(
            approvedOutstandingQuantity,
            pendingOutstandingQuantity,
            "Already ordered quantity"
        );

        const suggestedQuantity = calculateReplenishment({
            targetLevel: target.targetLevel,
            availableQuantity: part.availableQuantity,
            alreadyOrderedQuantity,
        });

        return {
            partId: String(part._id),
            partCode: part.partCode,
            partName: part.name,
            compatibleModels: part.compatibleModels,
            reorderLevel: part.reorderLevel,
            targetLevel: target.targetLevel,
            availableQuantity: part.availableQuantity,
            recentConsumption:
                consumptionByPart.get(target.partId) || 0,
            approvedOutstandingQuantity,
            pendingOutstandingQuantity,
            alreadyOrderedQuantity,
            suggestedQuantity,
        };
    });

    return {
        usageFrom,
        snapshotAt,
        items,
    };
};

const getReplenishmentSuggestions = async (targets) => {
    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            result = await readSuggestions(targets, session);
        });

        return result;
    } finally {
        await session.endSession();
    }
};

module.exports = {
    readSuggestions,
    getReplenishmentSuggestions,
};