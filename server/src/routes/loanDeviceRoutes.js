const express = require("express");
const {
  listLoanDevices,
} = require("../controllers/loanDeviceController");

const router = express.Router();

router.get("/", listLoanDevices);

module.exports = router;