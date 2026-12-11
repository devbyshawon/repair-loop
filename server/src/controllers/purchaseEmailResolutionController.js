const {
    resolvePurchaseEmail,
} = require("../services/purchaseEmailResolutionService");

const resolveOrderEmail = async (req, res, next) => {
    try {
        const result = await resolvePurchaseEmail({
            orderId: req.params.id,
            attemptId: req.params.attemptId,
            resolvedBy: req.user._id,
            outcome: req.body?.outcome,
            resolutionNote: req.body?.resolutionNote,
        });

        return res.json({
            success: true,
            message:
                result.order.emailStatus === "SENT"
                    ? "Email acceptance confirmed by reviewer. No new email was sent."
                    : "Email attempt resolved as not accepted. No new email was sent; an officer may retry.",
            ...result,
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error.name === "VersionError" || error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "The email state changed. Refresh and check.",
            });
        }

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

module.exports = { resolveOrderEmail };