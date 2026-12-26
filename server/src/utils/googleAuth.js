const googleClient = require("./googleClient");

const verifyGoogleAuthorizationCode = async (code) => {
    const { tokens } = await googleClient.getToken(code);

    if (!tokens.id_token) {
        return null;
    }

    const ticket = await googleClient.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID,
    });

    return ticket.getPayload();
};

module.exports = verifyGoogleAuthorizationCode;