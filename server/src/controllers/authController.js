const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const generateSecureToken = require("../utils/generateSecureToken");
const { sendVerificationEmail } = require("../services/authEmailService");
const verifyGoogleAuthorizationCode = require("../utils/googleAuth");

const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

const isValidPhone = (phone) => {
    return /^\+?[0-9]{7,15}$/.test(phone);
};

const createAuthToken = (user) => {
    if (!process.env.JWT_SECRET) {
        const error = new Error("Authentication configuration error.");
        error.statusCode = 500;
        throw error;
    }
    return jwt.sign(
        {
            id: String(user._id),
            role: user.role,
        },
        process.env.JWT_SECRET,
        {
            expiresIn: process.env.JWT_EXPIRES_IN || "1d",
        }
    );
};

const serializeUser = (user) => {
    const id = String(user._id);
    return {
        id,
        _id: id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone || "",
        role: user.role,
        isEmailVerified: Boolean(user.isEmailVerified),
        authProvider: user.authProvider || "local",
    };
};

const getRequestBody = (req) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        return {};
    }

    return req.body;
};

const registerCustomer = async (req, res, next) => {
    try {
        const { fullName, email, phone, password, confirmPassword, acceptedTerms } = getRequestBody(req);
        if (typeof fullName !== "string" || typeof email !== "string" || typeof phone !== "string" ||
            typeof password !== "string" || typeof confirmPassword !== "string" || acceptedTerms === undefined
        ) {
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

        if (!process.env.CLIENT_URL) {
            console.error("CLIENT_URL is not configured.");
            return res.status(500).json({
                success: false,
                message: "Application configuration error.",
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

        const hashedPassword = await bcrypt.hash(password, 12);

        const { rawToken, hashedToken } = generateSecureToken();
        const configuredExpiry = Number(process.env.EMAIL_VERIFICATION_EXPIRY_HOURS);
        const expiryHours =
            Number.isFinite(configuredExpiry) && configuredExpiry > 0
                ? configuredExpiry
                : 24;

        const emailVerificationExpires = new Date(
            Date.now() + expiryHours * 60 * 60 * 1000
        );

        const newUser = new User({
            fullName: normalizedName,
            email: normalizedEmail,
            phone: normalizedPhone,
            password: hashedPassword,
            role: "Customer",
            isEmailVerified: false,
            emailVerificationToken: hashedToken,
            emailVerificationExpires,
            emailVerificationLastSentAt: new Date(),
            acceptedTerms: true,
        });

        await newUser.save();

        try {
            await sendVerificationEmail(
                normalizedEmail,
                normalizedName,
                rawToken,
                expiryHours
            );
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
                    id: String(newUser._id),
                    _id: String(newUser._id),
                    fullName: newUser.fullName,
                    email: newUser.email,
                    role: newUser.role,
                    isEmailVerified: false,
                    emailVerificationLastSentAt:
                        newUser.emailVerificationLastSentAt,
                },
            });
        }

        return res.status(201).json({
            success: true,
            emailSent: true,
            message:
                "Registration successful. Please check your email to verify your account.",
            user: {
                id: String(newUser._id),
                _id: String(newUser._id),
                fullName: newUser.fullName,
                email: newUser.email,
                phone: newUser.phone,
                role: newUser.role,
                isEmailVerified: false,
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
        const { code, acceptedTerms } = getRequestBody(req);

        if (typeof code !== "string" || !code.trim()) {
            return res.status(400).json({
                success: false,
                message: "Google authorization code is required.",
            });
        }

        if (req.get("X-Requested-With") !== "XmlHttpRequest") {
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

        const payload = await verifyGoogleAuthorizationCode(code.trim());
        if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

        const googleId = payload.sub;
        const email = payload.email.trim().toLowerCase();
        const fullName = typeof payload.name === "string" ? payload.name.trim() : "";

        if (!isValidEmail(email)) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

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
                message:
                    "Your account has been deactivated. Please contact the administrator.",
            });
        }

        if (user.email !== email) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

        const token = createAuthToken(user);

        return res.status(200).json({
            success: true,
            message: "Google registration/sign-in successful.",
            token,
            user: serializeUser(user),
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    "An account with this email or Google account already exists. Please sign in.",
            });
        }

        console.error("Google registration error:", error);
        return next(error);
    }
};

const loginCustomer = async (req, res, next) => {
    try {
        const { email, password } = getRequestBody(req);

        if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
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
                message:
                    "Your account has been deactivated. Please contact the administrator.",
            });
        }

        if (!user.isEmailVerified) {
            return res.status(403).json({
                success: false,
                message: "Please verify your email before logging in.",
                emailVerified: false,
            });
        }

        const token = createAuthToken(user);
        return res.status(200).json({
            success: true,
            message: "Login successful.",
            token,
            user: serializeUser(user),
        });
    } catch (error) {
        console.error("Customer login error:", error);
        return next(error);
    }
};

const loginWithGoogle = async (req, res, next) => {
    try {
        const { code } = getRequestBody(req);
        if (typeof code !== "string" || !code.trim()) {
            return res.status(400).json({
                success: false,
                message: "Google authorization code is required.",
            });
        }

        if (req.get("X-Requested-With") !== "XmlHttpRequest") {
            return res.status(403).json({
                success: false,
                message: "Invalid Google authentication request.",
            });
        }

        const payload = await verifyGoogleAuthorizationCode(code.trim());
        if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

        const email = payload.email.trim().toLowerCase();
        if (!isValidEmail(email)) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
            });
        }

        const user = await User.findOne({ googleId: payload.sub, });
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

        if (user.email !== email) {
            return res.status(401).json({
                success: false,
                message: "Google account information could not be verified.",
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
                message:
                    "Your account has been deactivated. Please contact the administrator.",
            });
        }

        const token = createAuthToken(user);

        return res.status(200).json({
            success: true,
            message: "Google login successful.",
            token,
            user: serializeUser(user),
        });
    } catch (error) {
        console.error("Google login error:", error);
        return next(error);
    }
};

module.exports = { registerCustomer, registerWithGoogle, loginCustomer, loginWithGoogle, };