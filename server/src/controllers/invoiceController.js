const { randomUUID } = require("crypto");

const Invoice = require("../models/Invoice");
const RepairCase = require("../models/RepairCase");

const { calculateInvoiceAmounts, bdtToPaisa, } = require("../utils/invoiceUtils");

const createInvoice = async (req, res, next) => {
    try {
        const { repairCaseId, quotationVersion } = req.body;
        if (!repairCaseId) {
            return res.status(400).json({
                success: false,
                message: "Repair case ID is required.",
            });
        }

        const repairCase = await RepairCase.findById(repairCaseId);
        if (!repairCase) {
            return res.status(404).json({
                success: false,
                message: "Repair case not found.",
            });
        }

        if (repairCase.status !== "Approved") {
            return res.status(400).json({
                success: false,
                message: "The repair case must have an approved quotation.",
            });
        }

        if (!repairCase.customerUser) {
            return res.status(400).json({
                success: false,
                message: "This repair case has no linked customer account.",
            });
        }

        if (quotationVersion !== undefined && 
            (!Number.isInteger(Number(quotationVersion)) || Number(quotationVersion) < 1)) {
            return res.status(400).json({
                success: false,
                message: "Invalid quotation version.",
            });
        }

        const acceptedQuotations = (repairCase.quotations || [])
            .filter((quotation) => quotation.status === "Accepted")
            .sort((a, b) => b.version - a.version);

        const quotation = quotationVersion !== undefined
            ? acceptedQuotations.find(
                (item) => item.version === Number(quotationVersion)
            )
            : acceptedQuotations[0];

        if (!quotation) {
            return res.status(400).json({
                success: false,
                message: "No matching accepted quotation was found.",
            });
        }

        if (!Array.isArray(quotation.items) || quotation.items.length === 0) {
            return res.status(400).json({
                success: false,
                message: "The accepted quotation contains no invoice items.",
            });
        }

        const existingInvoice = await Invoice.findOne({
            repairCase: repairCase._id,
            quotationVersion: quotation.version,
        });

        if (existingInvoice) {
            return res.status(409).json({
                success: false,
                message: "An invoice already exists for this quotation.",
                invoice: existingInvoice,
            });
        }

        const items = quotation.items.map((item) => {
            if (
                !["Part", "Labour"].includes(item.type) ||
                !Number.isSafeInteger(item.quantity) ||
                item.quantity < 1 ||
                typeof item.description !== "string" ||
                !item.description.trim()
            ) {
                throw new Error("The accepted quotation contains invalid item data.");
            }

            const unitPricePaisa = bdtToPaisa(item.unitPrice);
            const lineTotalPaisa = unitPricePaisa * item.quantity;

            if (!Number.isSafeInteger(lineTotalPaisa)) {
                throw new Error("Quotation line total exceeds the safe amount limit.");
            }

            return {
                description: item.description.trim(),
                itemType: item.type,
                quantity: item.quantity,
                unitPricePaisa,
                lineTotalPaisa,
            };
        });

        const quotationTotalPaisa = bdtToPaisa(quotation.total);

        const calculatedItemsTotal = items.reduce(
            (sum, item) => sum + item.lineTotalPaisa,
            0
        );

        if (
            !Number.isSafeInteger(calculatedItemsTotal) ||
            calculatedItemsTotal !== quotationTotalPaisa
        ) {
            return res.status(400).json({
                success: false,
                message: "Quotation total does not match its item totals. Please review the quotation.",
            });
        }

        const amounts = calculateInvoiceAmounts({
            items,
            adjustments: [],
        });

        const invoice = await Invoice.create({
            invoiceNumber: `RL-INV-${Date.now()}-${randomUUID()
                .slice(0, 6)
                .toUpperCase()}`,
            repairCase: repairCase._id,
            customer: repairCase.customerUser,
            quotationVersion: quotation.version,
            items,
            ...amounts,
            adjustments: [],
            status: amounts.outstandingAmountPaisa === 0 ? "Paid" : "Issued",
            createdBy: req.user._id,
        });

        return res.status(201).json({
            success: true,
            message: "Invoice generated successfully.",
            invoice,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "An invoice already exists for this quotation.",
            });
        }

        if (
            error.message.includes("BDT amount") ||
            error.message.includes("integer paisa") ||
            error.message.includes("quotation contains invalid")
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};

const getInvoices = async (req, res, next) => {
    try {
        const filter = req.user.role === "Customer"
            ? { customer: req.user._id }
            : {};

        const invoices = await Invoice.find(filter)
            .populate("customer", "fullName email phone")
            .populate("createdBy", "fullName role")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: invoices.length,
            invoices,
        });
    } catch (error) {
        next(error);
    }
};

const getInvoiceById = async (req, res, next) => {
    try {
        const filter = { _id: req.params.id };

        if (req.user.role === "Customer") {
            filter.customer = req.user._id;
        }

        const invoice = await Invoice.findOne(filter)
            .populate("customer", "fullName email phone")
            .populate("createdBy", "fullName role");

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: "Invoice not found.",
            });
        }

        return res.status(200).json({
            success: true,
            invoice,
        });
    } catch (error) {
        next(error);
    }
};

const addInvoiceAdjustment = async (req, res, next) => {
    try {
        const { adjustmentType, amount, reason } = req.body;

        if (
            !["Discount", "Additional Charge"].includes(adjustmentType) ||
            typeof amount !== "number" ||
            !Number.isFinite(amount) ||
            amount <= 0 ||
            typeof reason !== "string" ||
            !reason.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid adjustment type, positive BDT amount, and reason.",
            });
        }

        let amountPaisa;

        try {
            amountPaisa = bdtToPaisa(amount);
        } catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        const invoice = await Invoice.findById(req.params.id);

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: "Invoice not found.",
            });
        }

        if (invoice.status === "Void" || invoice.status === "Paid") {
            return res.status(400).json({
                success: false,
                message: "Adjustments cannot be added to a void or fully paid invoice.",
            });
        }

        const adjustmentTotal = adjustmentType === "Discount"
            ? -amountPaisa
            : amountPaisa;

        const newTotal = invoice.totalAmountPaisa + adjustmentTotal;

        if (
            !Number.isSafeInteger(newTotal) ||
            newTotal < invoice.paidAmountPaisa ||
            newTotal < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Adjustment cannot reduce the invoice below the amount already paid.",
            });
        }

        invoice.adjustments.push({
            adjustmentType,
            amountPaisa,
            reason: reason.trim(),
            approvedBy: req.user._id,
            approvedAt: new Date(),
        });

        invoice.totalAmountPaisa = newTotal;
        invoice.outstandingAmountPaisa = newTotal - invoice.paidAmountPaisa;

        invoice.status = invoice.outstandingAmountPaisa === 0
            ? "Paid"
            : invoice.paidAmountPaisa > 0
                ? "Partially Paid"
                : "Issued";

        await invoice.save();

        return res.status(200).json({
            success: true,
            message: "Invoice adjustment recorded successfully.",
            invoice,
        });
    } catch (error) {
        next(error);
    }
};

module.exports = { createInvoice, getInvoices, 
    getInvoiceById, addInvoiceAdjustment, };