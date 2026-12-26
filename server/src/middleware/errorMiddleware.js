const errorMiddleware = (error, req, res, next) => {
    console.error("Application Error:", error);

    if (error.name === "ValidationError") {
        const messages = Object.values(error.errors).map((item) => item.message);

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

    if (error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "A record with this value already exists.",
        });
    }

    if (error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON payload.",
        });
    }

    if (error.name === "MulterError") {
        return res.status(400).json({
            success: false,
            message: error.message || "File upload error.",
        });
    }

    const status = Number.isInteger(error.statusCode || error.status)
        ? (error.statusCode || error.status)
        : 500;
    return res.status(status).json({
        success: false,
        message: status < 500 ? error.message : "Internal server error.",
    });
};

module.exports = errorMiddleware;