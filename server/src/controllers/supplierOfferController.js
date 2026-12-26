const mongoose = require('mongoose');

const SupplierRequirement = require('../models/SupplierRequirement');
const SupplierOffer = require('../models/SupplierOffer');

const { isValidDate, evaluateSupplierOffer } = require('../utils/supplierQuotationUtils');

const hasText = (value) => {
    return (typeof value === "string" && value.trim().length > 0);
};

const createSupplierOffer = async (req, res) => {
    let session;

    try {
        session = await mongoose.startSession();
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({success: false, message: "Invalid requirement ID"});
        }

        const { supplierName, offeredSpecification, specificationCode, offeredQuantity,
            unitPrice, deliveryCharge, expectedDeliveryDate, warrantyTerms } = req.body ?? {};
        const textFields = {supplierName, offeredSpecification, specificationCode, warrantyTerms};

        for (const field in textFields) {
            if (!hasText(textFields[field])) {
                return res.status(400).json({success: false, message: `${field} must be a non-empty string`});
            }
        }

        if (!Number.isInteger(offeredQuantity) || offeredQuantity < 1) {
            return res.status(400).json({success: false, message: "Offered quantity must be a positive integer"});
        }

        if (typeof unitPrice !== "number" || !Number.isFinite(unitPrice) || unitPrice < 0) {
            return res.status(400).json({success: false, message: "Unit price must be a non-negative number"});
        }

        if (typeof deliveryCharge !== "number" || !Number.isFinite(deliveryCharge) || deliveryCharge < 0) {
            return res.status(400).json({success: false, message: "Delivery charge must be a non-negative number"});
        }

        if (!isValidDate(expectedDeliveryDate)) {
            return res.status(400).json({success: false, message: "Delivery date must be a valid YYYY-MM-DD date"});
        }

        let createdOffer;
        let evaluation;

        await session.withTransaction(async () => {
            const requirement = await SupplierRequirement.findOneAndUpdate(
                {
                    _id: id,
                    status: "open"
                },
                {
                    $inc: {
                        offerRevision: 1
                    }
                },
                {
                    returnDocument: "after",
                    session,
                    runValidators: true
                }
            );

            if (!requirement) {
                const existingRequirement = await SupplierRequirement.findById(id).session(session);
                if (!existingRequirement) {
                    throw new Error("REQUIREMENT_NOT_FOUND");
                }
                throw new Error("REQUIREMENT_ALREADY_SELECTED");
            }

            const [newOffer] = await SupplierOffer.create([{
                requirementId: requirement._id,
                supplierName: supplierName.trim(),
                offeredSpecification: offeredSpecification.trim(),
                specificationCode: specificationCode.trim().toUpperCase(),
                offeredQuantity,
                unitPrice,
                deliveryCharge,
                expectedDeliveryDate: new Date(`${expectedDeliveryDate}T00:00:00.000Z`),
                warrantyTerms: warrantyTerms.trim()
            }], { session });

            createdOffer = newOffer;
            evaluation = evaluateSupplierOffer(newOffer, requirement);
        });

        return res.status(201).json({
            success: true,
            message: "Supplier quotation saved successfully",
            data: {
                ...createdOffer.toObject(),
                ...evaluation
            }
        });

    } catch (error) {
        if (error.message === "REQUIREMENT_NOT_FOUND") {
            return res.status(404).json({
                success: false,
                message: "Spare-part requirement not found"
            });
        }

        if (error.message === "REQUIREMENT_ALREADY_SELECTED") {
            return res.status(409).json({
                success: false,
                message: "Cannot add offers after supplier selection"
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: Object.values(error.errors).map(item => item.message)
            });
        }

        console.error("Create supplier offer error:", error);

        return res.status(500).json({success: false, message:"Internal server error"});
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

const getSupplierOffers = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({success: false, message: "Invalid requirement ID"});
        }

        const requirement = await SupplierRequirement.findById(id);
        if (!requirement) {
            return res.status(404).json({success: false, message: "Spare-part requirement not found"});
        }

        const offers = await SupplierOffer.find({
            requirementId: requirement._id
        }).sort({ createdAt: 1 });

        return res.status(200).json({
            success: true,
            message: "Supplier quotations retrieved successfully",
            data: {
                requirementId: requirement._id,
                partName: requirement.partName,
                count: offers.length,
                offers
            }
        });

    } catch (error) {
        console.error("Get supplier offers error:", error);
        return res.status(500).json({success: false, message: "Internal server error"});
    }
};

const compareSupplierOffers = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json({success: false, message: "Invalid requirement ID"});
        }

        const requirement = await SupplierRequirement.findById(id);
        if (!requirement) {
        return res.status(404).json({success: false, message: "Spare-part requirement not found"});
        }

        const offers = await SupplierOffer.find({requirementId: requirement._id}).sort({ createdAt: 1 });

        const comparison = offers.map((offer) => {
            const evaluation = evaluateSupplierOffer(
                offer,
                requirement
            );

            return {
                ...offer.toObject(),
                ...evaluation
            };
        });

        const eligibleOffers = comparison.filter(
            (offer) => offer.isEligible
        );

        const ineligibleOffers = comparison.filter(
            (offer) => !offer.isEligible
        );

        return res.status(200).json({success: true, message: "Supplier comparison generated successfully",
            data: {
                requirement: {
                    id: requirement._id,
                    partName: requirement.partName,
                    deviceModel: requirement.deviceModel,
                    requiredSpecification:
                        requirement.requiredSpecification,
                    specificationCode: requirement.specificationCode,
                    requiredQuantity: requirement.requiredQuantity
                },
                totalOffers: comparison.length,
                eligibleCount: eligibleOffers.length,
                ineligibleCount: ineligibleOffers.length,
                offers: comparison
            }
        });
    } catch (error) {
        console.error("Compare supplier offers error:", error);

        return res.status(500).json({success: false, message: "Internal server error"});
    }
};

module.exports = { createSupplierOffer, getSupplierOffers, compareSupplierOffers };