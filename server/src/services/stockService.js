const mongoose = require("mongoose");

const Part = require("../models/Part");
const StockMovement = require("../models/StockMovement");

const stockError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const movementDirections = {
    OPENING: 1,
    RECEIPT: 1,
    DAMAGE: -1,
    REPAIR_ISSUE: -1,
};

// Internal function: callers must provide a transaction session.
const applyStockMovement = async (data, session) => {
    if (!session || !session.inTransaction()) {
        throw stockError("A stock transaction is required.", 500);
    }

    const {
        partId,
        type,
        quantity,
        reason,
        recordedBy,
        operationKey,
        reference,
    } = data;

    if (!mongoose.isObjectIdOrHexString(partId)) {
        throw stockError("Invalid part ID.");
    }

    if (!mongoose.isObjectIdOrHexString(recordedBy)) {
        throw stockError("A valid staff user is required.");
    }

    if (!Object.hasOwn(movementDirections, type)) {
        throw stockError(
            "Unsupported movement. Adjustments require the approval service."
        );
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        throw stockError("Quantity must be a positive whole number.");
    }

    if (
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.trim().length > 1000
    ) {
        throw stockError("Provide a reason of up to 1000 characters.");
    }

    if (
        typeof operationKey !== "string" ||
        !operationKey.trim() ||
        operationKey.trim().length > 200
    ) {
        throw stockError("A valid operation key is required.");
    }

    const part = await Part.findById(partId).session(session);

    if (!part) {
        throw stockError("Part not found.", 404);
    }

    if (type === "OPENING") {
        const existingMovement = await StockMovement.exists({
            part: partId,
        }).session(session);

        if (existingMovement || part.availableQuantity !== 0) {
            throw stockError(
                "Opening stock can only be recorded before other movements.",
                409
            );
        }
    }

    const balanceAfter =
        part.availableQuantity + movementDirections[type] * quantity;

    if (!Number.isSafeInteger(balanceAfter)) {
        throw stockError("The resulting quantity is too large.");
    }

    if (balanceAfter < 0) {
        throw stockError(
            `Insufficient stock. Available quantity: ${part.availableQuantity}.`,
            409
        );
    }

    part.availableQuantity = balanceAfter;
    await part.save({ session });

    const [movement] = await StockMovement.create(
        [
            {
                part: part._id,
                type,
                quantity,
                balanceAfter,
                reason: reason.trim(),
                recordedBy,
                operationKey: operationKey.trim(),
                reference,
            },
        ],
        { session }
    );

    return { part, movement };
};

const recordStockMovement = async (data) => {
    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            result = await applyStockMovement(data, session);
        });

        return result;
    } catch (error) {
        if (error.code === 11000) {
            throw stockError(
                "This stock operation or opening stock was already recorded.",
                409
            );
        }

        throw error;
    } finally {
        await session.endSession();
    }
};

module.exports = {
    applyStockMovement,
    recordStockMovement,
};