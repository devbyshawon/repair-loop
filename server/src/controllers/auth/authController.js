const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const User = require("../../models/User");
const sendEmail = require("../../services/emailService");
const generateVerificationToken = require("../../utils/generateVerificationToken");

const jwt = require("jsonwebtoken");
const googleClient = require("../../utils/googleClient");

const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
};

const isValidPhone = (phone) => {
    const phoneRegex = /^\+?[0-9]{7,15}$/;
    return phoneRegex.test(phone);
};

const escapeHtml = (value) => {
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

const registerCustomer = async (req, res, next) => {
  try {
    const { fullName, email, phone, password, confirmPassword, acceptedTerms, } = req.body;

    if (!fullName || !email || !phone || !password || 
        !confirmPassword || acceptedTerms === undefined) {
        return res.status(400).json({
            success: false,
            message: "All fields are required.",
        });
    }

    const normalizedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone.trim();

    if (normalizedName.length < 2 || normalizedName.length > 100) {
        return res.status(400).json({
            success: false,
            message: "Full name must be between 2 and 100 characters.",
        });
    }

    if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid email address.",
        });
    }

    if (!isValidPhone(normalizedPhone)) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid phone number.",
        });
    }

    if (password.length < 8) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least 8 characters.",
        });
    }

    if (!/[A-Z]/.test(password)) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least one uppercase letter.",
        });
    }

    if (!/[a-z]/.test(password)) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least one lowercase letter.",
        });
    }

    if (!/[0-9]/.test(password)) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least one number.",
        });
    }

    if (password !== confirmPassword) {
        return res.status(400).json({
            success: false,
            message: "Passwords do not match.",
        });
    }

    if (acceptedTerms !== true) {
        return res.status(400).json({
            success: false,
            message: "You must accept the Terms and Conditions.",
        });
    }

    const existingUser = await User.findOne({ email: normalizedEmail, });

    if (existingUser) {
        if (!existingUser.isEmailVerified) {
            return res.status(409).json({
            success: false,
            message:
                "An unverified account already exists with this email. Please request a new verification email.",
            });
        }

        return res.status(409).json({
            success: false,
            message: "An account with this email already exists.",
        });
    }

    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const { verificationToken, hashedToken, } = generateVerificationToken();

    const expiryHours = Number(process.env.EMAIL_VERIFICATION_EXPIRY_HOURS) || 24;

    const emailVerificationExpires = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    const newUser = new User({
        fullName: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
        password: hashedPassword,

        role: "Customer",

        isEmailVerified: false,

        emailVerificationToken: hashedToken,
        emailVerificationExpires,

        acceptedTerms: true,
    });

    await newUser.save();

    const clientUrl = process.env.CLIENT_URL;

    if (!clientUrl) {
        throw new Error("CLIENT_URL is not configured.");
    }

    const verificationLink = `${clientUrl}/verify-email?token=${
        encodeURIComponent(verificationToken)
    }`;

    const safeName = escapeHtml(normalizedName);

    const emailHtml = `
        <!DOCTYPE html>
        <html>
            <body style="font-family: Arial, sans-serif; color: #3E102A;">
            <h2>Welcome to RepairLoop, ${safeName}!</h2>

            <p>
                Thank you for creating your RepairLoop account.
            </p>

            <p>
                Please verify your email address by clicking
                the button below.
            </p>

            <p>
                <a
                href="${verificationLink}"
                style="
                    display: inline-block;
                    padding: 12px 24px;
                    background-color: #FF9D28;
                    color: #3E102A;
                    text-decoration: none;
                    border-radius: 6px;
                    font-weight: bold;
                "
                >
                Verify My Email
                </a>
            </p>

            <p>
                This verification link expires in ${expiryHours} hours.
            </p>

            <p>
                If you did not create this account, please ignore this email.
            </p>

            <p>Regards,<br />RepairLoop Team</p>
            </body>
        </html>
        `;

    try {
        await sendEmail({
            to: normalizedEmail,
            subject: "Verify Your RepairLoop Account",
            text: `
            Welcome to RepairLoop, ${normalizedName}.

            Verify your email using this link:
            ${verificationLink}

            This link expires in ${expiryHours} hours.
            `,
            html: emailHtml,
        });
    } catch (emailError) {
        console.error(
            "Registration email delivery failed:",
            emailError.message
        );

        return res.status(202).json({
            success: true,
            emailSent: false,
            message:
            "Your account was created, but the verification email could not be sent. Please request a new verification email.",
            user: {
            id: newUser._id,
            fullName: newUser.fullName,
            email: newUser.email,
            role: newUser.role,
            isEmailVerified: newUser.isEmailVerified,
            emailVerificationLastSentAt: new Date(),
            },
        });
    }

    return res.status(201).json({
        success: true,
        emailSent: true,
        message:
            "Registration successful. Please check your email to verify your account.",
        user: {
            id: newUser._id,
            fullName: newUser.fullName,
            email: newUser.email,
            phone: newUser.phone,
            role: newUser.role,
            isEmailVerified: newUser.isEmailVerified,
        },
    });
    } catch (error) {
        if (error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "An account with this email already exists.",
        });
        }

        console.error("Customer registration error:", error);

        return next(error);
    }
};

const registerWithGoogle = async (req, res, next) => {
    try {
        const { code, acceptedTerms } = req.body;

        if (!code) {
            return res.status(400).json({
                success: false,
                message: "Google authorization code is required.",
            });
        }

        // Validate Google's popup-flow CSRF protection header.
        if (
            req.get("X-Requested-With") !== "XmlHttpRequest"
        ) {
            return res.status(403).json({
                success: false,
                message: "Invalid Google authentication request.",
            });
        }

        if (acceptedTerms !== true) {
            return res.status(400).json({
                success: false,
                message: "You must accept the Terms and Conditions.",
            });
        }

        // Exchange authorization code for Google tokens.
        const { tokens } = await googleClient.getToken(code);

        if (!tokens.id_token) {
            return res.status(401).json({
                success: false,
                message: "Google did not return a valid ID token.",
            });
        }

        // Verify the Google ID token.
        const ticket = await googleClient.verifyIdToken({
            idToken: tokens.id_token,
            audience: process.env.GOOGLE_CLIENT_ID,
        });

        const payload = ticket.getPayload();

        if (
            !payload ||
            !payload.sub ||
            !payload.email ||
            payload.email_verified !== true
        ) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

        const googleId = payload.sub;
        const email = payload.email.toLowerCase().trim();
        const fullName = payload.name?.trim();

        if (!fullName) {
            return res.status(400).json({
                success: false,
                message: "Your Google profile does not contain a name.",
            });
        }

        let user = await User.findOne({ googleId });

        if (!user) {
            const existingUser = await User.findOne({ email });

            if (existingUser) {
                return res.status(409).json({
                    success: false,
                    message:
                        "An account already exists with this email. Please sign in using your existing method.",
                });
            }

            user = await User.create({
                fullName,
                email,
                googleId,
                authProvider: "google",
                role: "Customer",
                isEmailVerified: true,
                acceptedTerms: true,
            });
        }

        if (user.role !== "Customer") {
            return res.status(403).json({
                success: false,
                message:
                    "Google customer sign-in is not permitted for this account.",
            });
        }

        if (user.isActive === false) {
            return res.status(403).json({
                success: false,
                message: "Your account has been deactivated. Please contact the administrator.",
            });
        }

        const token = jwt.sign(
            {
                id: user._id,
                role: user.role,
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "1d",
            }
        );

        return res.status(200).json({
            success: true,
            message: "Google registration/sign-in successful.",
            token,
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                isEmailVerified: user.isEmailVerified,
                authProvider: user.authProvider,
            },
        });

    } catch (error) {
        console.error("Google registration error:", error);

        return next(error);
    }
};

const loginCustomer = async (req, res, next) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required.",
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address.",
            });
        }

        const user = await User.findOne({ email: normalizedEmail, }).select("+password");
        if (!user || user.authProvider !== "local" || !user.password) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password.",
            });
        }

        const isPasswordCorrect = await bcrypt.compare(password, user.password);
        if (!isPasswordCorrect) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password.",
            });
        }

        if (user.isActive === false) {
            return res.status(403).json({
                success: false,
                message: "Your account has been deactivated. Please contact the administrator.",
            });
        }

        if (!user.isEmailVerified) {
            return res.status(403).json({
                success: false,
                message: "Please verify your email before logging in.",
                emailVerified: false,
            });
        }

        const token = jwt.sign(
            {
                id: user._id,
                role: user.role,
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "1d",
            }
        );

        return res.status(200).json({
            success: true,
            message: "Login successful.",
            token,
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                isEmailVerified: user.isEmailVerified,
                authProvider: user.authProvider,
            },
        });

    } catch (error) {
        console.error("Customer login error:", error);
        return next(error);
    }
};

const loginWithGoogle = async (req, res, next) => {
    try {
        const { code } = req.body;

        if (!code) {
            return res.status(400).json({
                success: false,
                message: "Google authorization code is required.",
            });
        }

        // Validate Google's popup-flow CSRF protection header.
        if (req.get("X-Requested-With") !== "XmlHttpRequest") {
            return res.status(403).json({
                success: false,
                message: "Invalid Google authentication request.",
            });
        }

        // Exchange authorization code for Google tokens.
        const { tokens } = await googleClient.getToken(code);

        if (!tokens.id_token) {
            return res.status(401).json({
                success: false,
                message: "Google did not return a valid ID token.",
            });
        }

        // Verify Google ID token.
        const ticket = await googleClient.verifyIdToken({
            idToken: tokens.id_token,
            audience: process.env.GOOGLE_CLIENT_ID,
        });

        const payload = ticket.getPayload();

        if (
            !payload ||
            !payload.sub ||
            !payload.email ||
            payload.email_verified !== true
        ) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

        const user = await User.findOne({
            googleId: payload.sub,
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "No RepairLoop account found. Please register first.",
            });
        }

        if (user.authProvider !== "google") {
            return res.status(401).json({
                success: false,
                message: "Please sign in using your registered login method.",
            });
        }

        if (user.role !== "Customer") {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to access customer login.",
            });
        }

        if (user.isActive === false) {
            return res.status(403).json({
                success: false,
                message: "Your account has been deactivated. Please contact the administrator.",
            });
        }

        const token = jwt.sign(
            {
                id: user._id,
                role: user.role,
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "1d",
            }
        );

        return res.status(200).json({
            success: true,
            message: "Google login successful.",
            token,
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                isEmailVerified: user.isEmailVerified,
                authProvider: user.authProvider,
            },
        });

    } catch (error) {
        console.error("Google login error:", error);
        return next(error);
    }
};

module.exports = { registerCustomer, registerWithGoogle, loginCustomer, loginWithGoogle };