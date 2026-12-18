const express = require("express");

const { handleSuccessfulGatewayCallback, handleUnsuccessfulGatewayCallback, 
    handleSSLCommerzIPN, } = require("../controllers/paymentController");

const router = express.Router();

router.post("/success", handleSuccessfulGatewayCallback);
router.post("/fail", handleUnsuccessfulGatewayCallback);
router.post("/cancel", handleUnsuccessfulGatewayCallback);
router.post("/ipn", handleSSLCommerzIPN);

module.exports = router;