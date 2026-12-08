const express = require("express");

const { registerCustomer, registerWithGoogle, } = require("../controllers/authController");

const router = express.Router();

router.post("/register", registerCustomer);
router.post("/google", registerWithGoogle);

module.exports = router;