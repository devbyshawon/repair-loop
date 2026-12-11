const mongoose = require("mongoose");

const supplierRequirement = require("../../models/feature_3/SupplierRequirement");
const SupplierOffer = require("../../models/feature_3/SupplierOffer");

const { evaluateSupplierOffer } = require("../../utils/feature_3/supplierQuotationUtils");

const recordSupplierSelection = async (req, res) => {
    try {
        const { id } = req.params;
        const { selectedOfferId, selectionReason } = req.body ?? {};

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({success: false, message: "Invalid requirement ID"});
        }

        if (!mongoose.isObjectIdOrHexString(selectedOfferId)) {
            return res.status(400).json({success: false, message: "Invalid selected offer ID"});
        }

        if (typeof selectionReason !== "string" || selectionReason.trim().length < 10) {
            return res.status(400).json({success: false, message: "Selection reason must contain at least 10 characters"});
        }

        const requirement = await supplierRequirement.findById(id);
        if (!requirement) {
            return res.status(404).json({success: false, message: "Spare-part requirement not found"});
        }

        if (requirement.status !== "open") {
            return res.status(409).json({success: false, message: "A supplier has already been selected"});
        }

        const offer = await SupplierOffer.findOne({_id: selectedOfferId, requirementId: requirement._id});
        if (!offer) {
            return res.status(404).json({success: false, message: "Supplier offer not found for this requirement"});
        }

        const evaluation = evaluateSupplierOffer(offer, requirement);
        if (!evaluation.isEligible) {
            return res.status(422).json({success: false, message: "Ineligible supplier offer cannot be selected", reasons: evaluation.ineligibilityReasons});
        }

        
        const updatedRequirement = await supplierRequirement.findOneAndUpdate(
            { 
                _id: requirement._id, 
                status: "open" 
            },
            {
                $set: {
                    selectedOfferId: offer._id,
                    selectedBy: req.user._id,
                    selectionReason: selectionReason.trim(),
                    selectedAt: new Date(),
                    status: "selected"
                }
            },
            { 
                returnDocument: "after", 
                runValidators: true 
            }
        );

        if (!updatedRequirement) {
            return res.status(409).json({success: false, message: "Supplier selection has already been finalized"});
        }

        return res.status(200).json({
        success: true,
        message: "Supplier selection recorded successfully",
        data: {
            requirementId: updatedRequirement._id,
            status: updatedRequirement.status,
            selectedOfferId: offer._id,
            selectedBy: updatedRequirement.selectedBy,
            supplierName: offer.supplierName,
            totalCost: evaluation.totalCost,
            selectionReason: updatedRequirement.selectionReason,
            selectedAt: updatedRequirement.selectedAt,
            purchaseOrderCreated: false,
            inventoryChanged: false
        }
        });
    } catch (error) {
        console.error("Record supplier selection error:", error);
        return res.status(500).json({success: false, message: "Internal server error"});
    }
};

const getSupplierSelection = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({success: false, message: "Invalid requirement ID"});
        }
        
        const requirement = await supplierRequirement.findById(id);
        if (!requirement) {
            return res.status(404).json({success: false, message: "Spare-part requirement not found"});
        }

        if (requirement.status === "open") {
            return res.status(200).json({
                success: true,
                message: "No supplier selection recorded yet",
                data: {
                    requirementId: requirement._id,
                    status: requirement.status,
                    selection: null
                }
            });
        }

        if (!requirement.selectedOfferId || !requirement.selectedBy || !requirement.selectedAt) {
            console.error("Inconsistent supplier selection data:", requirement._id);
            return res.status(500).json({
                success: false,
                message: "Supplier selection data is inconsistent"
            });
        }

        const offer = await SupplierOffer.findOne({_id: requirement.selectedOfferId, requirementId: requirement._id});
        if (!offer) {
            return res.status(404).json({success: false, message: "Recorded supplier offer no longer exists"});
        }

        const evaluation = evaluateSupplierOffer(offer, requirement);
        return res.status(200).json({
            success: true,
            message: "Recorded supplier selection retrieved successfully",
            data: {
                requirementId: requirement._id,
                status: requirement.status,
                selection: {
                    selectedOfferId: offer._id,
                    selectedBy: requirement.selectedBy,
                    supplierName: offer.supplierName,
                    totalCost: evaluation.totalCost,
                    selectionReason: requirement.selectionReason,
                    selectedAt: requirement.selectedAt
                },
                purchaseOrderCreated: false,
                inventoryChanged: false
            }
        });
        
    } catch (error) {
        console.error("Get supplier selection error:", error);
        return res.status(500).json({success: false, message: "Internal server error"});
    }
};

module.exports = { recordSupplierSelection, getSupplierSelection };