const isValidDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value);
};

const calculateTotalCost = (offer, requirement) => {
    const partCost = offer.unitPrice * requirement.requiredQuantity;

    const total = partCost + offer.deliveryCharge;

    return Math.round(total * 100) / 100;
};

const evaluateSupplierOffer = (offer, requirement) => {
    const reasons = [];

    if (offer.specificationCode !== requirement.specificationCode) {
        reasons.push("Specification mismatch");
    }

    if (offer.offeredQuantity < requirement.requiredQuantity) {
        reasons.push("Insufficient offered quantity");
    }

    const isEligible = reasons.length === 0;

    return {isEligible, status: isEligible ? "Suitable" : "Ineligible", ineligibilityReasons: reasons, totalCost: calculateTotalCost(offer, requirement)};
};

module.exports = { isValidDate, calculateTotalCost, evaluateSupplierOffer};