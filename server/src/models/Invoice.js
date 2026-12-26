const mongoose = require("mongoose");

const invoiceItemSchema = new mongoose.Schema(
    {
        description: { type: String, required: true, trim: true },
        itemType: {
            type: String,
            enum: ["Part", "Labour"],
            required: true,
        },
        quantity: {
            type: Number,
            required: true,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: "Quantity must be an integer.",
            },
        },
        unitPricePaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit price must be integer paisa.",
            },
        },
        lineTotalPaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Line total must be integer paisa.",
            },
        },
    },
    { _id: false }
);

const invoiceAdjustmentSchema = new mongoose.Schema(
    {
        adjustmentType: {
            type: String,
            enum: ["Discount", "Additional Charge"],
            required: true,
        },
        amountPaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit price must be integer paisa.",
            },
        },
        reason: { type: String, required: true, trim: true },
        approvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        approvedAt: { type: Date, required: true },
        complaint: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ServiceComplaint",
            default: null,
        },
    },
    { _id: false }
);

const invoiceSchema = new mongoose.Schema(
    {
        invoiceNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        repairCase: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "RepairCase",
            required: true,
            index: true,
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        quotationVersion: { type: Number, required: true, min: 1 },
        items: {
            type: [invoiceItemSchema],
            required: true,
            validate: {
                validator: (items) => items.length > 0,
                message: "An invoice must contain at least one item.",
            },
        },
        subtotalPaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit price must be integer paisa.",
            },
        },
        adjustments: { type: [invoiceAdjustmentSchema], default: [] },
        totalAmountPaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit price must be integer paisa.",
            },
        },
        paidAmountPaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit price must be integer paisa.",
            },
        },
        outstandingAmountPaisa: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit price must be integer paisa.",
            },
        },
        currency: {
            type: String,
            enum: ["BDT"],
            default: "BDT",
            required: true,
        },
        status: {
            type: String,
            enum: ["Issued", "Partially Paid", "Paid", "Void"],
            default: "Issued",
        },
        issuedAt: { type: Date, default: Date.now },
        dueDate: { type: Date, default: null },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

invoiceSchema.pre("validate", function () {
    const safeInteger = (value) => Number.isSafeInteger(value) && value >= 0;

    // Validate all invoice-level financial values.
    const financialFields = [
        "subtotalPaisa",
        "totalAmountPaisa",
        "paidAmountPaisa",
        "outstandingAmountPaisa",
    ];

    for (const field of financialFields) {
        if (!safeInteger(this[field])) {
            this.invalidate(
                field,
                `${field} must be a non-negative safe integer in paisa.`
            );
        }
    }

    // Validate item totals and recalculate the subtotal.
    let calculatedSubtotal = 0;

    for (const item of this.items || []) {
        if (
            !Number.isSafeInteger(item.quantity) ||
            item.quantity < 1 ||
            !safeInteger(item.unitPricePaisa) ||
            !safeInteger(item.lineTotalPaisa)
        ) {
            this.invalidate("items", "Invoice item amounts must be valid integer paisa values.");
            return;
        }

        const expectedLineTotal = item.quantity * item.unitPricePaisa;

        if (
            !Number.isSafeInteger(expectedLineTotal) ||
            item.lineTotalPaisa !== expectedLineTotal
        ) {
            this.invalidate("items", "Invoice item line total is inconsistent.");
            return;
        }

        calculatedSubtotal += item.lineTotalPaisa;

        if (!Number.isSafeInteger(calculatedSubtotal)) {
            this.invalidate("subtotalPaisa", "Invoice subtotal exceeds the safe integer limit.");
            return;
        }
    }

    if (calculatedSubtotal !== this.subtotalPaisa) {
        this.invalidate("subtotalPaisa", "Subtotal does not match the invoice items.");
    }

    // Recalculate total using approved adjustments.
    let calculatedTotal = calculatedSubtotal;

    for (const adjustment of this.adjustments || []) {
        if (
            !safeInteger(adjustment.amountPaisa) ||
            adjustment.amountPaisa < 1
        ) {
            this.invalidate("adjustments", "Adjustment amount must be positive integer paisa.");
            return;
        }

        if (adjustment.adjustmentType === "Additional Charge") {
            calculatedTotal += adjustment.amountPaisa;
        } else if (adjustment.adjustmentType === "Discount") {
            calculatedTotal -= adjustment.amountPaisa;
        } else {
            this.invalidate("adjustments", "Invalid adjustment type.");
            return;
        }

        if (!Number.isSafeInteger(calculatedTotal)) {
            this.invalidate("totalAmountPaisa", "Invoice total exceeds the safe integer limit.");
            return;
        }
    }

    if (calculatedTotal < 0 || calculatedTotal !== this.totalAmountPaisa) {
        this.invalidate("totalAmountPaisa", "Invoice total does not match its items and adjustments.");
    }

    // Paid amount plus outstanding amount must equal the invoice total.
    if (
        safeInteger(this.paidAmountPaisa) &&
        safeInteger(this.outstandingAmountPaisa) &&
        safeInteger(this.totalAmountPaisa)
    ) {
        if (this.paidAmountPaisa > this.totalAmountPaisa) {
            this.invalidate("paidAmountPaisa", "Paid amount cannot exceed the invoice total.");
        }

        if (
            this.paidAmountPaisa + this.outstandingAmountPaisa !==
            this.totalAmountPaisa
        ) {
            this.invalidate(
                "outstandingAmountPaisa",
                "Paid amount plus outstanding amount must equal the invoice total."
            );
        }
    }
});

invoiceSchema.index(
    { repairCase: 1, quotationVersion: 1 },
    { unique: true }
);

module.exports = mongoose.model("Invoice", invoiceSchema);