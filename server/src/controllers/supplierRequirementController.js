const mongoose = require("mongoose");
const Part = require("../models/Part");
const PurchaseOrder = require("../models/PurchaseOrder");
const SupplierRequirement = require("../models/SupplierRequirement");
const { F3_REFERENCE_PREFIX } = require("../services/purchaseOfferService");

const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

const resolveOptionalPart = async (rawPartId) => {
    if (rawPartId === undefined || rawPartId === null || rawPartId === "") {
        return null;
    }

    const partId = String(rawPartId).trim();
    if (!OBJECT_ID_HEX_REGEX.test(partId)) {
        const error = new Error("Invalid inventory part ID");
        error.statusCode = 400;
        throw error;
    }

    const part = await Part.findById(partId)
        .select("_id partCode name compatibleModels")
        .lean();

    if (!part) {
        const error = new Error("Linked inventory part not found");
        error.statusCode = 404;
        throw error;
    }

    return part;
};

const createSupplierRequirement = async (req, res) => {
    try {
        const {
            partName,
            deviceModel,
            requiredSpecification,
            specificationCode,
            requiredQuantity,
        } = req.body ?? {};

        const rawPartId = req.body?.partId ?? req.body?.part;

        const textFields = {
            partName,
            deviceModel,
            requiredSpecification,
            specificationCode,
        };
        for (const field in textFields) {
            const value = textFields[field];

            if (typeof value !== "string" || !value.trim()) {
                return res.status(400).json({
                    success: false,
                    message: `${field} is required and must be a non-empty string`,
                });
            }
        }

        if (!Number.isInteger(requiredQuantity) || requiredQuantity < 1) {
            return res.status(400).json({
                success: false,
                message: "Required quantity must be a positive integer",
            });
        }

        const linkedPart = await resolveOptionalPart(rawPartId);

        const created = await SupplierRequirement.create({
            part: linkedPart ? linkedPart._id : null,
            partName: partName.trim(),
            deviceModel: deviceModel.trim(),
            requiredSpecification: requiredSpecification.trim(),
            specificationCode: specificationCode.trim().toUpperCase(),
            requiredQuantity,
        });

        const populated = await SupplierRequirement.findById(created._id)
            .populate("part", "partCode name compatibleModels")
            .lean();

        return res.status(201).json({
            success: true,
            message: "Spare-part requirement created successfully",
            data: populated,
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: Object.values(error.errors).map(
                    (item) => item.message
                ),
            });
        }

        console.error("Create requirement error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const getSupplierRequirements = async (req, res) => {
    try {
        const requirements = await SupplierRequirement.find({})
            .sort({ createdAt: -1 })
            .select(
                "part partName deviceModel requiredSpecification specificationCode requiredQuantity status selectedOfferId createdAt"
            )
            .populate("part", "partCode name")
            .lean();

        return res.status(200).json({
            success: true,
            message: "Supplier requirements retrieved successfully",
            data: {
                requirements,
                count: requirements.length,
            },
        });
    } catch (error) {
        console.error("Get requirements error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const getSupplierRequirement = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid requirement ID",
            });
        }

        const requirement = await SupplierRequirement.findById(id)
            .populate("part", "partCode name compatibleModels")
            .lean();

        if (!requirement) {
            return res.status(404).json({
                success: false,
                message: "Spare-part requirement not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Spare-part requirement retrieved successfully",
            data: requirement,
        });
    } catch (error) {
        console.error("Get requirement error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

const linkSupplierRequirementPart = async (req, res) => {
    let session;

    try {
        const { id } = req.params;

        if (!OBJECT_ID_HEX_REGEX.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid requirement ID",
            });
        }

        const rawPartId = req.body?.partId ?? req.body?.part;
        const linkedPart = await resolveOptionalPart(rawPartId);

        if (!linkedPart) {
            return res.status(400).json({
                success: false,
                message: "Select a valid inventory part to link.",
            });
        }

        session = await mongoose.startSession();
        let updatedRequirement;

        await session.withTransaction(async () => {
            const requirement = await SupplierRequirement.findById(id).session(session);
            if (!requirement) {
                const error = new Error("Spare-part requirement not found");
                error.statusCode = 404;
                throw error;
            }

            if (requirement.selectedOfferId) {
                const existingActiveOrder = await PurchaseOrder.exists({
                    "selectedOffer.source": "F3",
                    "selectedOffer.reference": `${F3_REFERENCE_PREFIX}${String(requirement.selectedOfferId)}`,
                    approvalStatus: { $in: ["PENDING", "APPROVED"] },
                }).session(session);

                if (
                    existingActiveOrder &&
                    String(requirement.part || "") !== String(linkedPart._id)
                ) {
                    const error = new Error(
                        "Cannot change the linked part after active purchase orders exist for this selection."
                    );
                    error.statusCode = 409;
                    throw error;
                }
            }

            requirement.part = linkedPart._id;
            requirement.purchaseOrderRevision += 1;
            await requirement.save({ session });

            updatedRequirement = await SupplierRequirement.findById(requirement._id)
                .populate("part", "partCode name compatibleModels")
                .session(session)
                .lean();
        });

        return res.status(200).json({
            success: true,
            message: "Inventory part linked to supplier requirement successfully",
            data: updatedRequirement,
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        console.error("Link supplier requirement part error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

module.exports = {
    createSupplierRequirement,
    getSupplierRequirements,
    getSupplierRequirement,
    linkSupplierRequirementPart,
};