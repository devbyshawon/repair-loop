const requireVerifiedLoanEmail = (req, res, next) => {
  if (!req.user.isEmailVerified) {
    return res.status(403).json({
      success: false,
      message: "Please verify your email before continuing.",
    });
  }

  return next();
};

module.exports = requireVerifiedLoanEmail;