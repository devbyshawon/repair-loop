const planningError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const requireWholeNumber = (value, label) => {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw planningError(
            `${label} must be a non-negative whole number.`
        );
    }
};

const calculateReplenishment = ({
    targetLevel,
    availableQuantity,
    alreadyOrderedQuantity,
}) => {
    requireWholeNumber(targetLevel, "Target level");
    requireWholeNumber(availableQuantity, "Available quantity");
    requireWholeNumber(
        alreadyOrderedQuantity,
        "Already ordered quantity"
    );

    const shortage = Math.max(
        0,
        targetLevel - availableQuantity
    );

    return Math.max(0, shortage - alreadyOrderedQuantity);
};

module.exports = {
    planningError,
    requireWholeNumber,
    calculateReplenishment,
};