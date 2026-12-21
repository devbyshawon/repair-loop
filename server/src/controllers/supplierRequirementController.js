const mongoose = require("mongoose");
const SupplierRequirement = require("../models/SupplierRequirement");

const createSupplierRequirement = async (req, res) => {
    try {
        const { partName, deviceModel, requiredSpecification, specificationCode, requiredQuantity } = req.body ?? {};

        const textFields = { partName, deviceModel, requiredSpecification, specificationCode };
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

        const newRequirement = await SupplierRequirement.create({
            partName: partName.trim(),
            deviceModel: deviceModel.trim(),
            requiredSpecification: requiredSpecification.trim(),
            specificationCode: specificationCode.trim().toUpperCase(),
            requiredQuantity,
        });

        return res.status(201).json({
            success: true,
            message: "Spare-part requirement created successfully",
            data: newRequirement,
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

const getSupplierRequirements = async (req, res) => {
    try {
        const requirements = await SupplierRequirement.find({})
            .sort({ createdAt: -1 })
            .select(
                "partName deviceModel requiredSpecification specificationCode requiredQuantity status createdAt"
            )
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

module.exports = { createSupplierRequirement, getSupplierRequirements, getSupplierRequirement, };