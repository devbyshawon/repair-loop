const jwt = require("jsonwebtoken");
const User = require("../models/User");

const authenticateLoanUser = async (req, res, next) => {
  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      message: "Please log in to continue.",
    });
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret === "your_long_random_secret") {
    return res.status(500).json({
      success: false,
      message: "Server authentication is not configured.",
    });
  }

  let payload;

  try {
    payload = jwt.verify(match[1], secret, {
      algorithms: ["HS256"],
    });
  } catch {
    return res.status(401).json({
      success: false,
      message: "Your session is invalid or expired. Please log in again.",
    });
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload.id !== "string" ||
    !/^[a-f0-9]{24}$/i.test(payload.id)
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid login token.",
    });
  }

  try {
    const user = await User.findById(payload.id)
      .select("_id fullName email phone role isEmailVerified")
      .lean();

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Account not found. Please log in again.",
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

const requireLoanCustomer = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in to continue.",
    });
  }

  if (req.user.role !== "Customer") {
    return res.status(403).json({
      success: false,
      message: "Only customers can perform this action.",
    });
  }

  if (!req.user.isEmailVerified) {
    return res.status(403).json({
      success: false,
      message: "Please verify your email before continuing.",
    });
  }

  return next();
};

module.exports = {
  authenticateLoanUser,
  requireLoanCustomer,
};