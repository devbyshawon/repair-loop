const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const Part = require("../models/Part");
const {
    applyStockMovement,
    recordStockMovement,
} = require("../services/stockService");

const StockAdjustment = require("../models/StockAdjustment");

const {
    reviewStockAdjustment,
} = require("../services/stockAdjustmentService");

const StockMovement = require("../models/StockMovement");

const handleInventoryError = (error, res, next) => {
    if (error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "The part code or stock operation already exists.",
        });
    }

    if (error.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: Object.values(error.errors)
                .map((item) => item.message)
                .join(" "),
        });
    }

    if (error.statusCode) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.message,
        });
    }

    return next(error);
};

const listParts = async (req, res, next) => {
    try {
        const search = String(req.query.search || "").trim();

        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search must not exceed 100 characters.",
            });
        }

        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 100000 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid page and a limit from 1 to 100.",
            });
        }

        const filter = {};

        if (search) {
            const escaped = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.$or = [
                { name: { $regex: escaped, $options: "i" } },
                { partCode: { $regex: escaped, $options: "i" } },
                { compatibleModels: { $regex: escaped, $options: "i" } },
            ];
        }

        if (req.query.lowStock === "true") {
            filter.$expr = {
                $lt: ["$availableQuantity", "$reorderLevel"],
            };
        }

        const [parts, total] = await Promise.all([
            Part.find(filter)
                .sort({ name: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Part.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            parts: parts.map((part) => ({
                ...part,
                isLowStock:
                    part.availableQuantity < part.reorderLevel,
                isOutOfStock: part.availableQuantity === 0,
            })),
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const createPart = async (req, res, next) => {
    const {
        partCode,
        name,
        description,
        compatibleModels,
        unitCost,
        reorderLevel,
        openingQuantity = 0,
    } = req.body;

    if (
        ![partCode, name, description].every(
            (value) => typeof value === "string" && value.trim()
        ) ||
        !Array.isArray(compatibleModels) ||
        compatibleModels.length === 0 ||
        compatibleModels.length > 100 ||
        !compatibleModels.every(
            (model) => typeof model === "string" && model.trim()
        ) ||
        typeof unitCost !== "number" ||
        !Number.isFinite(unitCost) ||
        unitCost < 0 ||
        !Number.isSafeInteger(reorderLevel) ||
        reorderLevel < 0 ||
        !Number.isSafeInteger(openingQuantity) ||
        openingQuantity < 0
    ) {
        return res.status(400).json({
            success: false,
            message:
                "Provide the required part details, compatible models, a non-negative cost, and non-negative whole-number quantities.",
        });
    }

    if (!req.user?._id) {
        return res.status(401).json({
            success: false,
            message: "Authentication is required.",
        });
    }

    let session;

    try {
        session = await mongoose.startSession();
        let result;

        await session.withTransaction(async () => {
            const [part] = await Part.create(
                [
                    {
                        partCode,
                        name,
                        description,
                        compatibleModels: [
                            ...new Set(
                                compatibleModels.map((model) => model.trim())
                            ),
                        ],
                        unitCost,
                        reorderLevel,
                        availableQuantity: 0,
                    },
                ],
                { session }
            );

            result = part;

            if (openingQuantity > 0) {
                const stockResult = await applyStockMovement(
                    {
                        partId: part._id,
                        type: "OPENING",
                        quantity: openingQuantity,
                        reason: "Opening stock recorded when creating the part.",
                        recordedBy: req.user._id,
                        operationKey: `opening:${part._id}`,
                        reference: randomUUID(),
                    },
                    session
                );

                result = stockResult.part;
            }
        });

        return res.status(201).json({
            success: true,
            message: "Part created successfully.",
            part: result,
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

const getPart = async (req, res, next) => {
    try {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid part ID.",
            });
        }

        const part = await Part.findById(req.params.id).lean();

        if (!part) {
            return res.status(404).json({
                success: false,
                message: "Part not found.",
            });
        }

        return res.status(200).json({
            success: true,
            part: {
                ...part,
                isLowStock:
                    part.availableQuantity < part.reorderLevel,
                isOutOfStock: part.availableQuantity === 0,
            },
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const updatePart = async (req, res, next) => {
    try {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid part ID.",
            });
        }

        const allowedFields = [
            "partCode",
            "name",
            "description",
            "compatibleModels",
            "unitCost",
            "reorderLevel",
        ];

        const fields = Object.keys(req.body);

        if (
            fields.length === 0 ||
            fields.some((field) => !allowedFields.includes(field))
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Provide editable part details only. Stock must be changed through stock movements.",
            });
        }

        const updates = {};

        for (const field of fields) {
            const value = req.body[field];

            if (["partCode", "name", "description"].includes(field)) {
                if (typeof value !== "string" || !value.trim()) {
                    return res.status(400).json({
                        success: false,
                        message: `${field} must contain text.`,
                    });
                }

                updates[field] = value.trim();
            }

            if (field === "compatibleModels") {
                if (
                    !Array.isArray(value) ||
                    value.length === 0 ||
                    value.length > 100 ||
                    !value.every(
                        (model) =>
                            typeof model === "string" && model.trim()
                    )
                ) {
                    return res.status(400).json({
                        success: false,
                        message: "Provide between 1 and 100 compatible models.",
                    });
                }

                updates[field] = [
                    ...new Set(value.map((model) => model.trim())),
                ];
            }

            if (field === "unitCost") {
                if (
                    typeof value !== "number" ||
                    !Number.isFinite(value) ||
                    value < 0
                ) {
                    return res.status(400).json({
                        success: false,
                        message: "Unit cost must be a non-negative number.",
                    });
                }

                updates[field] = value;
            }

            if (field === "reorderLevel") {
                if (!Number.isSafeInteger(value) || value < 0) {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Reorder level must be a non-negative whole number.",
                    });
                }

                updates[field] = value;
            }
        }

        const part = await Part.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { returnDocument: "after", runValidators: true }
        );

        if (!part) {
            return res.status(404).json({
                success: false,
                message: "Part not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Part details updated successfully.",
            part,
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const getStockHistory = async (req, res, next) => {
    try {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid part ID.",
            });
        }

        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 100000 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid page and a limit from 1 to 100.",
            });
        }

        const partExists = await Part.exists({
            _id: req.params.id,
        });

        if (!partExists) {
            return res.status(404).json({
                success: false,
                message: "Part not found.",
            });
        }

        const filter = { part: req.params.id };

        const [movements, total] = await Promise.all([
            StockMovement.find(filter)
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate("recordedBy", "fullName")
                .populate("approvedBy", "fullName")
                .lean(),
            StockMovement.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            movements,
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const recordDamage = async (req, res, next) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({
                success: false,
                message: "Authentication is required.",
            });
        }

        const { quantity, reason, operationKey } = req.body;

        const result = await recordStockMovement({
            partId: req.params.id,
            type: "DAMAGE",
            quantity,
            reason,
            operationKey,
            recordedBy: req.user._id,
        });

        return res.status(201).json({
            success: true,
            message: "Damaged stock recorded successfully.",
            part: result.part,
            movement: result.movement,
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const requestStockAdjustment = async (req, res, next) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({
                success: false,
                message: "Authentication is required.",
            });
        }

        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid part ID.",
            });
        }

        const { direction, quantity, reason } = req.body;

        if (
            !["IN", "OUT"].includes(direction) ||
            !Number.isSafeInteger(quantity) ||
            quantity <= 0 ||
            typeof reason !== "string" ||
            !reason.trim() ||
            reason.trim().length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Provide direction IN or OUT, a positive whole-number quantity, and a reason of up to 1000 characters.",
            });
        }

        const partExists = await Part.exists({
            _id: req.params.id,
        });

        if (!partExists) {
            return res.status(404).json({
                success: false,
                message: "Part not found.",
            });
        }

        const adjustment = await StockAdjustment.create({
            part: req.params.id,
            direction,
            quantity,
            reason: reason.trim(),
            requestedBy: req.user._id,
            status: "PENDING",
        });

        return res.status(201).json({
            success: true,
            message:
                "Adjustment requested. Stock will change only after approval.",
            adjustment,
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const reviewAdjustment = async (req, res, next) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({
                success: false,
                message: "Authentication is required.",
            });
        }

        const adjustment = await reviewStockAdjustment({
            adjustmentId: req.params.adjustmentId,
            reviewerId: req.user._id,
            decision: req.body.decision,
            reviewReason: req.body.reviewReason,
        });

        return res.status(200).json({
            success: true,
            message:
                adjustment.status === "APPROVED"
                    ? "Adjustment approved and stock updated."
                    : "Adjustment rejected. Stock remains unchanged.",
            adjustment,
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

const listStockAdjustments = async (req, res, next) => {
    try {
        const { status, partId } = req.query;

        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 100000 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid page and a limit from 1 to 100.",
            });
        }

        const filter = {};

        if (status !== undefined) {
            if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid adjustment status.",
                });
            }

            filter.status = status;
        }

        if (partId !== undefined) {
            if (!mongoose.isObjectIdOrHexString(partId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid part ID.",
                });
            }

            filter.part = partId;
        }

        const [adjustments, total] = await Promise.all([
            StockAdjustment.find(filter)
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate("part", "partCode name availableQuantity")
                .populate("requestedBy", "fullName")
                .populate("reviewedBy", "fullName")
                .lean(),
            StockAdjustment.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            adjustments,
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return handleInventoryError(error, res, next);
    }
};

module.exports = {
    listParts,
    createPart,
    getPart,
    updatePart,
    getStockHistory,
    recordDamage,
    requestStockAdjustment,
    reviewAdjustment,
    listStockAdjustments,
};