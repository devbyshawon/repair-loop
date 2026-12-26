const mongoose = require("mongoose");

const Part = require("../models/Part");
const ReplenishmentPlan = require("../models/ReplenishmentPlan");

const {
    getReplenishmentSuggestions,
} = require("../services/replenishmentSuggestionService");

const {
    createReplenishmentPlan,
    reviewReplenishmentPlan,
} = require("../services/replenishmentPlanService");

const {
    planningError,
} = require("../utils/replenishmentUtils");

const asyncHandler = (handler) => async (req, res, next) => {
    try {
        await handler(req, res, next);
    } catch (error) {
        if (
            error.code === 11000 ||
            error.name === "VersionError"
        ) {
            return res.status(409).json({
                success: false,
                message: "The record changed or already exists. Refresh and check.",
            });
        }

        if (
            error.name === "ValidationError" ||
            error.name === "CastError"
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (
            Number.isInteger(error.statusCode) &&
            error.statusCode >= 400 &&
            error.statusCode < 500
        ) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

const pagination = (query) => {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);

    if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        page > 100000 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw planningError("Invalid page or limit.");
    }

    return { page, limit };
};

const populatePlan = (query) =>
    query
        .populate("createdBy", "fullName role")
        .populate("reviewedBy", "fullName role");

const listParts = asyncHandler(async (req, res) => {
    const { page, limit } = pagination(req.query);

    const [data, total] = await Promise.all([
        Part.find()
            .select(
                "partCode name compatibleModels reorderLevel availableQuantity"
            )
            .sort({ partCode: 1, _id: 1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Part.countDocuments(),
    ]);

    res.json({
        success: true,
        data,
        pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
        },
    });
});

const getSuggestions = asyncHandler(async (req, res) => {
    const snapshot = await getReplenishmentSuggestions(
        req.body?.items
    );

    res.json({
        success: true,
        ...snapshot,
    });
});

const listPlans = asyncHandler(async (req, res) => {
    const { page, limit } = pagination(req.query);
    const filter = {};

    if (req.query.status !== undefined) {
        if (
            !["PENDING", "APPROVED", "REJECTED"].includes(
                req.query.status
            )
        ) {
            throw planningError("Invalid plan status.");
        }

        filter.status = req.query.status;
    }

    const [data, total] = await Promise.all([
        populatePlan(ReplenishmentPlan.find(filter))
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        ReplenishmentPlan.countDocuments(filter),
    ]);

    res.json({
        success: true,
        data,
        pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
        },
    });
});

const getPlan = asyncHandler(async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
        throw planningError("Invalid replenishment plan ID.");
    }

    const plan = await populatePlan(
        ReplenishmentPlan.findById(req.params.id)
    ).lean();

    if (!plan) {
        throw planningError("Replenishment plan not found.", 404);
    }

    res.json({
        success: true,
        data: plan,
    });
});

const createPlan = asyncHandler(async (req, res) => {
    const body = req.body || {};

    const plan = await createReplenishmentPlan({
        title: body.title,
        note: body.note,
        items: body.items,
        operationKey: body.operationKey,
        createdBy: req.user._id,
    });

    res.status(201).json({
        success: true,
        message: "Restocking plan created. Manager review is required.",
        data: plan,
    });
});

const reviewPlan = asyncHandler(async (req, res) => {
    const body = req.body || {};

    const plan = await reviewReplenishmentPlan({
        planId: req.params.id,
        reviewerId: req.user._id,
        decision: body.decision,
        reviewReason: body.reviewReason,
    });

    res.json({
        success: true,
        message:
            plan.status === "APPROVED"
                ? "Restocking plan approved. No purchase order has been created."
                : "Restocking plan rejected.",
        data: plan,
    });
});

module.exports = {
    listParts,
    getSuggestions,
    listPlans,
    getPlan,
    createPlan,
    reviewPlan,
};