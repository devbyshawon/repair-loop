const errorMiddleware = (error, req, res, next) => {
    console.error("Application Error:", error);

    if (error.name === "ValidationError") {
        const messages = Object.values(error.errors).map(
        (item) => item.message
        );

        return res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: messages,
        });
    }

    if (error.name === "CastError") {
        return res.status(400).json({
        success: false,
        message: "Invalid resource identifier.",
        });
    }

    return res.status(500).json({
        success: false,
        message: "Internal server error.",
    });
};

module.exports = errorMiddleware;