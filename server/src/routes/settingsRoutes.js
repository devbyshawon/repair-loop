
const express = require("express");
const router = express.Router();

const authenticateUser = require("../middleware/authMiddleware");

const {
    getMySettings,
    updateMyProfile,
    changeMyPassword,
} = require("../controllers/settingsController");

router.get("/", authenticateUser, getMySettings);
router.patch("/profile", authenticateUser, updateMyProfile);
router.patch("/password", authenticateUser, changeMyPassword);

module.exports = router;