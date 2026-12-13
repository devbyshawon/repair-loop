const calculateInvoiceAmounts = ({ items, adjustments = [] }) => {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("An invoice must contain at least one item.");
    }

    if (!Array.isArray(adjustments)) {
        throw new Error("Invalid invoice adjustments.");
    }

    const subtotalPaisa = items.reduce((sum, item) => {
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || 
        !Number.isSafeInteger(item.unitPricePaisa) || item.unitPricePaisa < 0) {
            throw new Error("Invalid invoice item amount.");
        }

        const lineTotalPaisa =
            item.quantity * item.unitPricePaisa;

        if (!Number.isSafeInteger(lineTotalPaisa)) {
            throw new Error(
                "Invoice line total exceeds the safe amount limit."
            );
        }

        if (item.lineTotalPaisa !== lineTotalPaisa) {
            throw new Error(
                "Invoice line total does not match its quantity and unit price."
            );
        }

        const newSubtotal = sum + lineTotalPaisa;
        if (!Number.isSafeInteger(newSubtotal)) {
            throw new Error(
                "Invoice subtotal exceeds the safe calculation limit."
            );
        }

        return newSubtotal;
    }, 0);

    const adjustmentTotalPaisa = adjustments.reduce(
        (sum, adjustment) => {
            if (
                !["Discount", "Additional Charge"].includes(
                    adjustment.adjustmentType
                ) ||
                !Number.isSafeInteger(adjustment.amountPaisa) ||
                adjustment.amountPaisa < 1
            ) {
                throw new Error("Invalid invoice adjustment.");
            }

            const adjustmentValue =
                adjustment.adjustmentType === "Discount"
                    ? -adjustment.amountPaisa
                    : adjustment.amountPaisa;

            const newTotal = sum + adjustmentValue;
            if (!Number.isSafeInteger(newTotal)) {
                throw new Error(
                    "Invoice adjustments exceed the safe calculation limit."
                );
            }

            return newTotal;
        },
        0
    );

    const totalAmountPaisa = subtotalPaisa + adjustmentTotalPaisa;
    if (!Number.isSafeInteger(totalAmountPaisa)) {
        throw new Error(
            "Invoice total exceeds the safe calculation limit."
        );
    }

    if (totalAmountPaisa < 0) {
        throw new Error("Invoice total cannot be negative.");
    }

    return { subtotalPaisa, totalAmountPaisa, paidAmountPaisa: 0, 
        outstandingAmountPaisa: totalAmountPaisa,
    };
};

const calculateOutstandingAmount = (totalAmountPaisa, paidAmountPaisa) => {
    if (
        !Number.isSafeInteger(totalAmountPaisa) ||
        !Number.isSafeInteger(paidAmountPaisa) ||
        totalAmountPaisa < 0 ||
        paidAmountPaisa < 0 ||
        paidAmountPaisa > totalAmountPaisa
    ) {
        throw new Error("Invalid invoice payment amounts.");
    }

    return totalAmountPaisa - paidAmountPaisa;
};

const bdtToPaisa = (value) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        throw new Error("Invalid BDT amount.");
    }

    const paisa = Math.round(value * 100);
    if (!Number.isSafeInteger(paisa) || Math.abs(value * 100 - paisa) > 0.000001) {
        throw new Error(
            "BDT amount must have no more than two decimal places."
        );
    }

    return paisa;
};

const paisaToBdt = (paisa) => {
    if (!Number.isSafeInteger(paisa) || paisa < 0) {
        throw new Error("Invalid integer paisa amount.");
    }

    return paisa / 100;
};

module.exports = { calculateInvoiceAmounts, calculateOutstandingAmount, bdtToPaisa, paisaToBdt, };