const mongoose = require('mongoose');

const supplierOfferSchema = new mongoose.Schema(
  {
    requirementId: {type: mongoose.Schema.Types.ObjectId, ref: "SupplierRequirement", required: true, index: true},
    supplierName: {type: String, required: true, trim: true},
    offeredSpecification: {type: String, required: true, trim: true},
    specificationCode: {type: String, required: true, trim: true, uppercase: true},
    offeredQuantity: {type: Number, required: true, min: 1, validate: {validator: Number.isInteger, message: "Offered quantity must be an integer"}},
    unitPrice: {type: Number, required: true, min: 0},
    deliveryCharge: {type: Number, required: true, min: 0},
    expectedDeliveryDate: {type: Date, required: true},
    warrantyTerms: {type: String, required: true, trim: true}
  },
  {
    timestamps: true
  }
);

const SupplierOffer = mongoose.model("SupplierOffer", supplierOfferSchema);

module.exports = SupplierOffer;