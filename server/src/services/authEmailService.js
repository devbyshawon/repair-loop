const sendEmail = require("./emailService");

const getClientUrl = () => {
    if (!process.env.CLIENT_URL) {
        throw new Error("CLIENT_URL is not configured.");
    }

    return process.env.CLIENT_URL.replace(/\/$/, "");
};

const escapeHtml = (value = "") => {
    return String(value).replace(/[&<>"']/g, (character) => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        };

        return entities[character];
    });
};

const sendVerificationEmail = async (email, fullName, token, expiryHours = 24) => {
    const safeName = escapeHtml(fullName);
    const verificationLink = `${getClientUrl()}/verify-email?token=${encodeURIComponent(token)}`;
    await sendEmail({
        to: email,
        subject: "Verify Your RepairLoop Account",

        text: `
            Hello ${fullName},

            Please verify your RepairLoop account using this link:

            ${verificationLink}

            This link expires in ${expiryHours} hours.

            Regards,
            RepairLoop Team
        `,

        html: `
            <div style="font-family: Arial, sans-serif; color: #3E102A;">
                <h2>Verify Your RepairLoop Account</h2>

                <p>Hello ${safeName},</p>

                <p>
                    Please click the button below to verify
                    your RepairLoop account.
                </p>

                <a
                    href="${verificationLink}"
                    style="
                        display: inline-block;
                        padding: 12px 24px;
                        background: #FF9D28;
                        color: #3E102A;
                        text-decoration: none;
                        border-radius: 6px;
                        font-weight: bold;
                    "
                >
                    Verify Email
                </a>

                <p>This link expires in ${expiryHours} hours.</p>

                <p>Regards,<br/>RepairLoop Team</p>
            </div>
        `,
    });
};

const sendPasswordResetEmail = async (email, token, expiryMinutes = 60) => {
    const resetLink = `${getClientUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    await sendEmail({
        to: email,
        subject: "Reset Your RepairLoop Password",

        text: `
            Hello,

            We received a request to reset your RepairLoop password.

            Use the following link:

            ${resetLink}

            This link expires in ${expiryMinutes} minutes.

            If you did not request this, please ignore this email.

            Regards,
            RepairLoop Team
        `,

        html: `
            <div style="font-family: Arial, sans-serif; color: #3E102A;">
                <h2>Reset Your RepairLoop Password</h2>

                <p>
                    We received a request to reset your RepairLoop password.
                </p>

                <p>
                    Click the button below to create a new password.
                </p>

                <a
                    href="${resetLink}"
                    style="
                        display: inline-block;
                        padding: 12px 24px;
                        background: #FF9D28;
                        color: #3E102A;
                        text-decoration: none;
                        border-radius: 6px;
                        font-weight: bold;
                    "
                >
                    Reset Password
                </a>

                <p>This link expires in ${expiryMinutes} minutes.</p>

                <p>
                    If you did not request a password reset,
                    please ignore this email.
                </p>

                <p>Regards,<br/>RepairLoop Team</p>
            </div>
        `,
    });
};


const sendEmployeeInvitationEmail = async (email, fullName, role, token, expiryMinutes = 60) => {
    const safeName = escapeHtml(fullName);
    const safeRole = escapeHtml(role);
    const setupLink = `${getClientUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    await sendEmail({
        to: email,
        subject: "Your RepairLoop Employee Account Invitation",

        text: `
            Hello ${fullName},

            An administrator has created a RepairLoop employee account for you.

            Assigned Role: ${role}

            Please use the following link to set your password:

            ${setupLink}

            This link expires in ${expiryMinutes} minutes.

            Once your password is set, you can log in to RepairLoop.

            If you were not expecting this invitation, please contact
            your RepairLoop administrator.

            Regards,
            RepairLoop Team
        `,

        html: `
            <div style="font-family: Arial, sans-serif; color: #3E102A;">
                <h2>Welcome to RepairLoop!</h2>

                <p>Hello ${safeName},</p>

                <p>
                    An administrator has created a RepairLoop
                    employee account for you.
                </p>

                <p>
                    <strong>Assigned Role:</strong> ${safeRole}
                </p>

                <p>
                    Click the button below to set your account password.
                </p>

                <a
                    href="${setupLink}"
                    style="
                        display: inline-block;
                        padding: 12px 24px;
                        background: #FF9D28;
                        color: #3E102A;
                        text-decoration: none;
                        border-radius: 6px;
                        font-weight: bold;
                    "
                >
                    Set Your Password
                </a>

                <p>
                    This invitation link expires in ${expiryMinutes} minutes.
                </p>

                <p>
                    If you were not expecting this invitation,
                    please contact your RepairLoop administrator.
                </p>

                <p>Regards,<br/>RepairLoop Team</p>
            </div>
        `,
    });
};

module.exports = { sendVerificationEmail, sendPasswordResetEmail, sendEmployeeInvitationEmail, };