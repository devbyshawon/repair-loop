
const SANDBOX_URL = "https://sandbox.sslcommerz.com";

const initiateSSLCommerzSession = async ({transactionId, amount, customer}) => {
    const storeId = process.env.SSLCOMMERZ_STORE_ID;
    const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;

    const serverUrl = process.env.SERVER_URL;
    const baseUrl = process.env.SSLCOMMERZ_BASE_URL || SANDBOX_URL;

    if (!storeId || !storePassword || !serverUrl) {
        throw new Error("SSLCOMMERZ configuration is incomplete.");
    }

    if (baseUrl !== SANDBOX_URL) {
        throw new Error("Only SSLCOMMERZ sandbox is enabled for this feature.");
    }

    const callbackBase = `${serverUrl}/api/payments/sslcommerz`;

    const params = new URLSearchParams({
        store_id: storeId,
        store_passwd: storePassword,
        total_amount: amount.toFixed(2),
        currency: "BDT",
        tran_id: transactionId,

        success_url: `${callbackBase}/success`,
        fail_url: `${callbackBase}/fail`,
        cancel_url: `${callbackBase}/cancel`,
        ipn_url: `${callbackBase}/ipn`,

        cus_name: customer.fullName,
        cus_email: customer.email,
        cus_phone: customer.phone || "01700000000",
        cus_add1: "RepairLoop Customer",
        cus_city: "Dhaka",
        cus_postcode: "1000",
        cus_country: "Bangladesh",

        shipping_method: "NO",
        product_name: "Repair Service Invoice",
        product_category: "Service",
        product_profile: "general",
    });

    const response = await fetch(
        `${baseUrl}/gwprocess/v4/api.php`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params,
            signal: AbortSignal.timeout(15000),
        }
    );

    if (!response.ok) {
        throw new Error("SSLCOMMERZ session request failed.");
    }

    const data = await response.json();
    if (data.status !== "SUCCESS" || !data.GatewayPageURL || !data.sessionkey) {
        throw new Error(
            data.failedreason || "Could not create SSLCOMMERZ payment session."
        );
    }

    const gatewayUrl = new URL(data.GatewayPageURL);
    if (gatewayUrl.protocol !== "https:" || gatewayUrl.hostname !== "sandbox.sslcommerz.com") {
        throw new Error("Unexpected SSLCOMMERZ gateway URL.");
    }

    return { gatewayPageURL: data.GatewayPageURL, 
        sessionKey: data.sessionkey,
    };
};

const validateSSLCommerzTransaction = async (valId) => {
    const storeId = process.env.SSLCOMMERZ_STORE_ID;
    const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;

    if (!valId) {
        throw new Error("SSLCOMMERZ validation ID is required.");
    }

    if (!storeId || !storePassword) {
        throw new Error("SSLCOMMERZ credentials are not configured.");
    }

    const params = new URLSearchParams({
        val_id: valId,
        store_id: storeId,
        store_passwd: storePassword,
        format: "json",
    });

    const response = await fetch(
        `${SANDBOX_URL}/validator/api/validationserverAPI.php?${params}`,
        {
            signal: AbortSignal.timeout(15000),
        }
    );

    if (!response.ok) {
        throw new Error("SSLCOMMERZ validation request failed.");
    }

    const result = await response.json();
    if (result.APIConnect && result.APIConnect !== "DONE") {
        throw new Error("SSLCOMMERZ validation authentication failed.");
    }

    return result;
};

const querySSLCommerzTransactions = async (transactionId) => {
    if (!transactionId) {
        throw new Error("Merchant transaction ID is required.");
    }

    if (!process.env.SSLCOMMERZ_STORE_ID || !process.env.SSLCOMMERZ_STORE_PASSWORD) {
        throw new Error("SSLCOMMERZ credentials are not configured.");
    }

    const params = new URLSearchParams({
        tran_id: transactionId,
        store_id: process.env.SSLCOMMERZ_STORE_ID,
        store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD,
        format: "json",
    });

    const response = await fetch(
        `${SANDBOX_URL}/validator/api/merchantTransIDvalidationAPI.php?${params}`,
        {
            signal: AbortSignal.timeout(15000),
        }
    );

    if (!response.ok) {
        throw new Error("SSLCOMMERZ transaction query failed.");
    }

    const result = await response.json();

    if (result.APIConnect !== "DONE") {
        throw new Error("SSLCOMMERZ transaction query authentication failed.");
    }

    return result;
};

module.exports = { initiateSSLCommerzSession, validateSSLCommerzTransaction, querySSLCommerzTransactions, };