const mongoose = require("mongoose");

const SupplierRequirement = require("../models/SupplierRequirement");
const Part = require("../models/Part");

const createSupplierRequirement = async (req, res) => {
    try {
        const {
            partId,
            partName,
            deviceModel,
            requiredSpecification,
            specificationCode,
            requiredQuantity,
        } = req.body ?? {};

        const textFields = {
            partName,
            deviceModel,
            requiredSpecification,
            specificationCode,
        };

        for (const [field, value] of Object.entries(textFields)) {
            if (typeof value !== "string" || !value.trim()) {
                return res.status(400).json({
                    success: false,
                    message:
                        `${field} is required and must be a non-empty string`,
                });
            }
        }

        if (
            !Number.isSafeInteger(requiredQuantity) ||
            requiredQuantity < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Required quantity must be a positive safe integer",
            });
        }

        const requirementData = {
            partName: partName.trim(),
            deviceModel: deviceModel.trim(),
            requiredSpecification: requiredSpecification.trim(),
            specificationCode: specificationCode.trim().toUpperCase(),
            requiredQuantity,
        };

        // Existing F3 clients can omit partId.
        // F6 requires this explicit link before creating a purchase order.
        if (partId !== undefined) {
            if (!mongoose.isObjectIdOrHexString(partId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid inventory part ID",
                });
            }

            const part = await Part.findById(partId)
                .select("_id name compatibleModels")
                .lean();

            if (!part) {
                return res.status(404).json({
                    success: false,
                    message: "Inventory part not found",
                });
            }

            const normalize = (value) =>
                value.trim().toLowerCase();

            if (
                normalize(part.name) !==
                normalize(requirementData.partName)
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Part name must match the linked inventory part",
                });
            }

            const compatible = part.compatibleModels.some(
                (model) =>
                    normalize(model) ===
                    normalize(requirementData.deviceModel)
            );

            if (!compatible) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Device model must match a compatible model of the linked inventory part",
                });
            }

            requirementData.partId = part._id;
            requirementData.partName = part.name;
        }

        const requirement = await SupplierRequirement.create(
            requirementData
        );

        return res.status(201).json({
            success: true,
            message: "Spare-part requirement created successfully",
            data: requirement,
        });
    } catch (error) {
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

const getSupplierRequirement = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid requirement ID",
            });
        }

        const requirement = await SupplierRequirement.findById(id);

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

module.exports = {
    createSupplierRequirement,
    getSupplierRequirement,
};