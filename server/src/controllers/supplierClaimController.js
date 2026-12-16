const mongoose = require("mongoose");

const SupplierClaim = require("../models/SupplierClaim");
const SupplierClaimEvent = require("../models/SupplierClaimEvent");
const Settlement = require("../models/SupplierClaimSettlement");
const PurchaseOrder = require("../models/PurchaseOrder");
const PurchaseReceipt = require("../models/PurchaseReceipt");

const {
    createSupplierClaim,
    submitSupplierClaim,
    recordSupplierClaimResponse,
    decideSupplierClaim,
} = require("../services/supplierClaimService");

const {
    recordSupplierClaimReturn,
    recordSupplierClaimReplacement,
    recordSupplierClaimCredit,
} = require("../services/supplierClaimSettlementService");

const {
    closeSupplierClaim,
} = require("../services/supplierClaimClosureService");

const requestError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const validId = (value, label) => {
    if (!mongoose.isObjectIdOrHexString(value)) {
        throw requestError(`Invalid ${label}.`);
    }

    return value;
};

const asyncHandler = (handler) => async (req, res, next) => {
    try {
        await handler(req, res);
    } catch (error) {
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

        next(error);
    }
};

const getPagination = (query) => {
    const parse = (value, fallback, maximum) => {
        if (value === undefined) {
            return fallback;
        }

        if (
            typeof value !== "string" ||
            !/^[1-9]\d*$/.test(value)
        ) {
            throw requestError("Invalid pagination parameters.");
        }

        const number = Number(value);

        if (!Number.isSafeInteger(number) || number > maximum) {
            throw requestError("Pagination parameters are too large.");
        }

        return number;
    };

    const page = parse(query.page, 1, 1000000);
    const limit = parse(query.limit, 20, 100);

    return { page, limit, skip: (page - 1) * limit };
};

const paginationResult = (page, limit, total) => ({
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
});

const requireClaim = async (id) => {
    validId(id, "supplier claim ID");

    const exists = await SupplierClaim.exists({ _id: id });

    if (!exists) {
        throw requestError("Supplier claim not found.", 404);
    }
};

const listClaims = asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const filter = {};

    if (req.query.status !== undefined) {
        if (
            ![
                "OPEN",
                "SUBMITTED",
                "APPROVED",
                "REJECTED",
                "CLOSED",
            ].includes(req.query.status)
        ) {
            throw requestError("Invalid claim status.");
        }

        filter.status = req.query.status;
    }

    if (req.query.orderId !== undefined) {
        filter.purchaseOrder = validId(
            req.query.orderId,
            "purchase order ID"
        );
    }

    const [claims, total] = await Promise.all([
        SupplierClaim.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .populate("part", "partCode name availableQuantity")
            .populate("purchaseOrder", "orderNumber")
            .populate("createdBy", "fullName role")
            .lean(),
        SupplierClaim.countDocuments(filter),
    ]);

    res.json({
        success: true,
        data: claims,
        pagination: paginationResult(page, limit, total),
    });
});

const getClaim = asyncHandler(async (req, res) => {
    validId(req.params.id, "supplier claim ID");

    const claim = await SupplierClaim.findById(req.params.id)
        .populate(
            "part",
            "partCode name availableQuantity compatibleModels"
        )
        .populate(
            "purchaseOrder",
            "orderNumber orderedQuantity acceptedQuantity cancelledQuantity approvalStatus emailStatus"
        )
        .populate(
            "purchaseReceipt",
            "acceptedQuantity damagedQuantity incorrectQuantity shortageQuantity receivedAt reason"
        )
        .populate("createdBy", "fullName role")
        .populate("submittedBy", "fullName role")
        .populate("decidedBy", "fullName role")
        .populate("closedBy", "fullName role")
        .lean();

    if (!claim) {
        throw requestError("Supplier claim not found.", 404);
    }

    res.json({ success: true, data: claim });
});

const getClaimHistory = asyncHandler(async (req, res) => {
    await requireClaim(req.params.id);

    const type = req.query.type ?? "events";

    if (!["events", "settlements"].includes(type)) {
        throw requestError("History type must be events or settlements.");
    }

    const { page, limit, skip } = getPagination(req.query);
    const Model = type === "events" ? SupplierClaimEvent : Settlement;
    const filter = { claim: req.params.id };

    const [records, total] = await Promise.all([
        Model.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .populate("recordedBy", "fullName role")
            .lean(),
        Model.countDocuments(filter),
    ]);

    res.json({
        success: true,
        type,
        data: records,
        pagination: paginationResult(page, limit, total),
    });
});

const listClaimReceipts = asyncHandler(async (req, res) => {
    const orderId = validId(
        req.query.orderId,
        "purchase order ID"
    );

    const order = await PurchaseOrder.findById(orderId)
        .populate("part", "partCode name availableQuantity")
        .lean();

    if (!order) {
        throw requestError("Purchase order not found.", 404);
    }

    if (
        order.approvalStatus !== "APPROVED" ||
        order.emailStatus !== "SENT"
    ) {
        throw requestError(
            "Choose an approved and sent purchase order.",
            409
        );
    }

    const { page, limit, skip } = getPagination(req.query);
    const filter = { purchaseOrder: order._id };

    const [receipts, total] = await Promise.all([
        PurchaseReceipt.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .lean(),
        PurchaseReceipt.countDocuments(filter),
    ]);

    const claimed = await SupplierClaim.aggregate([
        {
            $match: {
                purchaseReceipt: {
                    $in: receipts.map((receipt) => receipt._id),
                },
            },
        },
        {
            $group: {
                _id: {
                    receipt: "$purchaseReceipt",
                    origin: "$origin",
                },
                quantity: { $sum: "$quantity" },
            },
        },
    ]);

    const claimedByOrigin = new Map(
        claimed.map((item) => [
            `${item._id.receipt}:${item._id.origin}`,
            item.quantity,
        ])
    );

    const data = receipts.map((receipt) => ({
        ...receipt,
        claimableAcceptedQuantity: Math.max(
            0,
            receipt.acceptedQuantity -
                (
                    claimedByOrigin.get(
                        `${receipt._id}:ACCEPTED_STOCK`
                    ) || 0
                )
        ),
        claimableDamagedQuantity: Math.max(
            0,
            receipt.damagedQuantity -
                (
                    claimedByOrigin.get(
                        `${receipt._id}:DAMAGED_ON_ARRIVAL`
                    ) || 0
                )
        ),
    }));

    res.json({
        success: true,
        order: {
            _id: order._id,
            orderNumber: order.orderNumber,
            part: order.part,
            supplierName: order.selectedOffer.supplierName,
            warrantyTerms: order.selectedOffer.warrantyTerms,
        },
        data,
        pagination: paginationResult(page, limit, total),
    });
});

const createClaim = asyncHandler(async (req, res) => {
    const body = req.body ?? {};

    const claim = await createSupplierClaim({
        receiptId: body.receiptId,
        origin: body.origin,
        quantity: body.quantity,
        defectDescription: body.defectDescription,
        evidenceNote: body.evidenceNote,
        requestedResolution: body.requestedResolution,
        operationKey: body.operationKey,
        createdBy: req.user._id.toString(),
    });

    res.status(201).json({
        success: true,
        message: "Supplier claim created.",
        data: claim,
    });
});

const actionHandler = (service, fields, message) =>
    asyncHandler(async (req, res) => {
        const body = req.body ?? {};
        const data = {};

        for (const field of fields) {
            data[field] = body[field];
        }

        // Actor and claim ID always come from trusted request context.
        data.claimId = req.params.id;
        data.recordedBy = req.user._id.toString();

        const result = await service(data);

        res.status(201).json({
            success: true,
            message,
            data: result,
        });
    });

const actionFields = ["note", "operationKey"];

const settlementFields = [
    "quantity",
    "note",
    "operationKey",
    "externalReference",
    "occurredAt",
];

const submitClaim = actionHandler(
    submitSupplierClaim,
    actionFields,
    "Claim submission recorded. No real supplier communication was sent."
);

const recordResponse = actionHandler(
    recordSupplierClaimResponse,
    actionFields,
    "Sample supplier response recorded."
);

const decideClaim = actionHandler(
    decideSupplierClaim,
    [
        ...actionFields,
        "decision",
        "approvedResolution",
        "returnRequired",
    ],
    "Supplier claim decision recorded."
);

const recordReturn = actionHandler(
    recordSupplierClaimReturn,
    settlementFields,
    "Defective-item return recorded."
);

const recordReplacement = actionHandler(
    recordSupplierClaimReplacement,
    settlementFields,
    "Accepted replacement recorded."
);

const recordCredit = actionHandler(
    recordSupplierClaimCredit,
    [...settlementFields, "amountMinor"],
    "Sample supplier credit recorded."
);

const closeClaim = actionHandler(
    closeSupplierClaim,
    actionFields,
    "Supplier claim closed."
);

module.exports = {
    listClaims,
    getClaim,
    getClaimHistory,
    listClaimReceipts,
    createClaim,
    submitClaim,
    recordResponse,
    decideClaim,
    recordReturn,
    recordReplacement,
    recordCredit,
    closeClaim,
};