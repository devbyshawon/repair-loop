import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import AuthBranding from "../../components/auth/AuthBranding";
import { verifyEmail, resendVerificationEmail, 
    changeVerificationEmail, } from "../../services/authService";

import "../../styles/auth.css";
import "../../styles/auth-verification.css";

import EmailIcon from "../../assets/icons/EmailIcon.svg";
import VerificationIcon from "../../assets/icons/Mail.svg";

const SuccessIcon = () => (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle
            cx="32"
            cy="32"
            r="25"
            stroke="currentColor"
            strokeWidth="4"
        />
        <path
            d="M20 32L28 40L45 23"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

const ExpiredIcon = () => (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle
            cx="32"
            cy="32"
            r="25"
            stroke="currentColor"
            strokeWidth="3"
        />
        <path
            d="M32 17V33L42 39"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M23 5H41"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
        />
    </svg>
);

// SHARED PAGE LAYOUT

const VerificationLayout = ({
    brandingTitle,
    brandingDescription,
    children,
}) => {
    return (
        <div className="auth-page">
            <AuthBranding
                title={brandingTitle}
                description={brandingDescription}
                footer="Your account security matters to us."
            />

            <main className="auth-main">
                {children}
            </main>
        </div>
    );
};

// FEEDBACK MESSAGE

const FeedbackMessage = ({ type, children }) => {
    if (!children) return null;

    return (
        <p className={`verification-feedback verification-feedback--${type}`}>
            {children}
        </p>
    );
};

// AUTH-03: VERIFY EMAIL LINK

export const VerifyEmailPage = () => {
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        const token = new URLSearchParams(location.search).get("token");

        if (!token) {
            navigate("/verification-expired", { replace: true });
            return;
        }

        let isActive = true;

        const verify = async () => {
            try {
                const response = await verifyEmail(token);

                if (!isActive) return;

                if (
                    response.success ||
                    response.code === "EMAIL_VERIFIED" ||
                    response.code === "ALREADY_VERIFIED"
                ) {
                    navigate("/verification-success", { replace: true });
                } else {
                    navigate("/verification-expired", { replace: true });
                }
            } catch (error) {
                if (!isActive) return;

                const code = error.response?.data?.code;

                if (code === "ALREADY_VERIFIED") {
                    navigate("/verification-success", { replace: true });
                } else {
                    navigate("/verification-expired", { replace: true });
                }
            }
        };

        verify();

        return () => {
            isActive = false;
        };
    }, [location.search, navigate]);

    return (
        <div className="auth-page">
            {/* LEFT BRANDING PANEL */}
            <AuthBranding
                title={<>One More<br />Step!</>}
                description={
                    <>
                        Verify your email address to<br />
                        secure your RepairLoop account<br />
                        and get started with our services.
                    </>
                }
                footer="Your account security matters to us."
            />

            {/* RIGHT REGISTRATION AREA */}
            <main className="auth-main">
                <section className="auth-card verification-card">
                    <div className="verification-loading">
                        <div className="verification-icon verification-icon--email">
                            <img
                                src={EmailIcon}
                                alt="Email"
                                width="80"
                                height="80"
                            />
                        </div>

                        <h2 className="auth-form-heading">
                            Verifying Your Email
                        </h2>

                        <p className="auth-form-description">
                            Please wait while we verify your email address.
                        </p>

                        <div className="verification-spinner" />

                        <p className="verification-loading-text">
                            This will only take a moment...
                        </p>
                    </div>
                </section>
            </main>
        </div>
    );
};

// AUTH-03: VERIFICATION PENDING

export const VerificationPendingPage = () => {
    const location = useLocation();
    const navigate = useNavigate();

    const [email, setEmail] = useState(
        location.state?.email ||
        new URLSearchParams(location.search).get("email") ||
        ""
    );

    const [showChangeEmail, setShowChangeEmail] = useState(false);
    const [newEmail, setNewEmail] = useState("");
    const [password, setPassword] = useState("");

    const [isResending, setIsResending] = useState(false);
    const [isChangingEmail, setIsChangingEmail] = useState(false);

    const [feedback, setFeedback] = useState({
        type: "",
        message: "",
    });

    useEffect(() => {
        if (location.state?.emailSent === false) {
            setFeedback({
                type: "warning",
                message:
                    "Your account was created, but the verification email could not be sent. Please try resending it.",
            });
        }
    }, [location.state]);

    const handleResend = async () => {
        if (!email.trim()) {
            setFeedback({
                type: "error",
                message: "Please enter your email address.",
            });
            return;
        }

        setIsResending(true);
        setFeedback({ type: "", message: "" });

        try {
            const response = await resendVerificationEmail(
                email.trim().toLowerCase()
            );

            if (response.emailSent === true) {
                setFeedback({
                    type: "success",
                    message: "A new verification email has been sent. Please check your inbox.",
                });
            } else if (response.emailSent === false) {
                setFeedback({
                    type: "warning",
                    message:
                        response.message ||
                        "We could not send the email right now. Please try again later.",
                });
            } else {
                setFeedback({
                    type: "success",
                    message:
                        response.message ||
                        "If your account needs verification, a new email will be sent.",
                });
            }
        } catch (error) {
            setFeedback({
                type: "error",
                message:
                    error.response?.data?.message ||
                    "Unable to resend the verification email. Please try again.",
            });
        } finally {
            setIsResending(false);
        }
    };

    const handleChangeEmail = async (event) => {
        event.preventDefault();

        if (!email.trim() || !newEmail.trim() || !password) {
            setFeedback({
                type: "error",
                message: "Please complete all fields.",
            });
            return;
        }

        if (newEmail.trim().toLowerCase() === email.trim().toLowerCase()) {
            setFeedback({
                type: "error",
                message: "Please enter a different email address.",
            });
            return;
        }

        setIsChangingEmail(true);
        setFeedback({ type: "", message: "" });

        try {
            const response = await changeVerificationEmail(
                email.trim().toLowerCase(),
                newEmail.trim().toLowerCase(),
                password
            );

            if (response.success) {
                setEmail(newEmail.trim().toLowerCase());
                setNewEmail("");
                setPassword("");
                setShowChangeEmail(false);

                setFeedback({
                    type: response.emailSent === false ? "warning" : "success",
                    message:
                        response.emailSent === false
                            ? "Your email address was changed, but we could not send the verification email. Please try resending it."
                            : "Your email address has been updated. Check your new inbox for the verification link.",
                });
            } else {
                setFeedback({
                    type: "error",
                    message:
                        response.message ||
                        "Unable to change your email address.",
                });
            }
        } catch (error) {
            setFeedback({
                type: "error",
                message:
                    error.response?.data?.message ||
                    "Unable to change your email address. Please try again.",
            });
        } finally {
            setIsChangingEmail(false);
        }
    };

    return (
        <div className="auth-page">
            {/* LEFT BRANDING PANEL */}
            <AuthBranding
                title={<>One More<br />Step!</>}
                description={
                    <>
                        Verify your email address to<br />
                        secure your RepairLoop account<br />
                        and get started with our services.
                    </>
                }
                footer="Your account security matters to us."
            />

            {/* RIGHT REGISTRATION AREA */}
            <main className="auth-main">
                <section className="auth-card verification-card">
                    <div className="verification-loading">
                        <div className="verification-icon verification-icon--email">
                            <img
                                src={EmailIcon}
                                alt="Email"
                                width="80"
                                height="80"
                            />
                        </div>

                        <h2 className="auth-form-heading">
                            Verify Your Email Address
                        </h2>

                        <p className="auth-form-description">
                            We've sent a verification link to your email address.
                        </p>

                        <div className="verification-email-box">
                            <span className="verification-email-label">
                               <img src={VerificationIcon} alt="Email" width="20" height="20"/> <span >Email sent to</span>
                            </span>

                            <strong className="verification-email-address">
                                {email || "Your registered email address"}
                            </strong>
                        </div>

                        <div className="verification-instructions">
                            <p>
                                Please check your inbox and click the verification link to activate your account.
                            </p>

                            <p>
                                If you don't see the email, please check your
                                spam or junk folder.
                            </p>
                        </div>

                        <FeedbackMessage type={feedback.type}>
                            {feedback.message}
                        </FeedbackMessage>

                        <button
                            type="button"
                            className="verification-primary-button"
                            onClick={handleResend}
                            disabled={isResending}
                        >
                            {isResending
                                ? "Sending..."
                                : "Resend Verification Email"}
                        </button>

                        <div className="verification-change-email">
                            <span>Wrong email address?</span>

                            <button
                                type="button"
                                className="verification-text-button"
                                onClick={() => {
                                    setShowChangeEmail((previous) => !previous);
                                    setFeedback({ type: "", message: "" });
                                }}
                            >
                                {showChangeEmail ? "Cancel" : "Change email"}
                            </button>
                        </div>

                        {showChangeEmail && (
                            <form
                                className="verification-change-form"
                                onSubmit={handleChangeEmail}
                            >
                                <label htmlFor="verification-new-email">
                                    New email address
                                </label>

                                <input
                                    id="verification-new-email"
                                    type="email"
                                    value={newEmail}
                                    onChange={(event) =>
                                        setNewEmail(event.target.value)
                                    }
                                    placeholder="Enter your new email"
                                    required
                                />

                                <label htmlFor="verification-password">
                                    Account password
                                </label>

                                <input
                                    id="verification-password"
                                    type="password"
                                    value={password}
                                    onChange={(event) =>
                                        setPassword(event.target.value)
                                    }
                                    placeholder="Enter your password"
                                    required
                                />

                                <button
                                    type="submit"
                                    className="verification-primary-button"
                                    disabled={isChangingEmail}
                                >
                                    {isChangingEmail
                                        ? "Updating..."
                                        : "Update Email Address"}
                                </button>
                            </form>
                        )}

                        <Link
                            to="/login"
                            className="verification-back-link"
                        >
                            Back to Login
                        </Link>
                    </div>
                </section>
            </main>
        </div>
    );
};

// AUTH-03A: VERIFICATION SUCCESSFUL

export const VerificationSuccessPage = () => {
    return (
        <VerificationLayout
            brandingTitle="You're All Set!"
            brandingDescription="Your email is verified! You're now ready to access your RepairLoop account and explore our services."
        >
            <section className="auth-card verification-card">
                <div className="verification-content verification-content--success">
                    <div className="verification-icon verification-icon--success">
                        <SuccessIcon />
                    </div>

                    <h2 className="auth-form-heading">
                        Email Verified Successfully!
                    </h2>

                    <p className="auth-form-description">
                        Your email address has been verified. Your RepairLoop
                        account is now ready.
                    </p>

                    <div className="verification-success-message">
                        Your account is now verified and ready to use.
                    </div>

                    <Link
                        to="/login"
                        className="verification-primary-button verification-link-button"
                    >
                        Continue to Login
                    </Link>
                </div>
            </section>
        </VerificationLayout>
    );
};

// AUTH-03B: VERIFICATION LINK EXPIRED

export const VerificationExpiredPage = () => {
    const location = useLocation();
    const [email, setEmail] = useState(
        location.state?.email ||
        new URLSearchParams(location.search).get("email") ||
        ""
    );

    const [isResending, setIsResending] = useState(false);

    const [feedback, setFeedback] = useState({
        type: "",
        message: "",
    });

    const handleResend = async (event) => {
        event.preventDefault();

        if (!email.trim()) {
            setFeedback({
                type: "error",
                message: "Please enter your email address.",
            });
            return;
        }

        setIsResending(true);
        setFeedback({ type: "", message: "" });

        try {
            const response = await resendVerificationEmail(
                email.trim().toLowerCase()
            );

            if (response.emailSent === true) {
                setFeedback({
                    type: "success",
                    message: "A new verification link has been sent to your email.",
                });
            } else if (response.emailSent === false) {
                setFeedback({
                    type: "warning",
                    message:
                        response.message ||
                        "We could not send the email right now. Please try again later.",
                });
            } else {
                setFeedback({
                    type: "success",
                    message:
                        response.message ||
                        "If your account needs verification, a new email will be sent.",
                });
            }
        } catch (error) {
            setFeedback({
                type: "error",
                message:
                    error.response?.data?.message ||
                    "Unable to resend the verification email. Please try again.",
            });
        } finally {
            setIsResending(false);
        }
    };

    return (
        <VerificationLayout
            brandingTitle="Need a New Link?"
            brandingDescription="Your previous verification link has expired. Request a new verification email to secure your RepairLoop account and get started."
        >
            <section className="auth-card verification-card">
                <div className="verification-content verification-content--expired">
                    <div className="verification-icon verification-icon--expired">
                        <ExpiredIcon />
                    </div>

                    <h2 className="auth-form-heading">
                        Verification Link Expired
                    </h2>

                    <p className="auth-form-description">
                        This verification link is no longer valid. Request a
                        new link to verify your email address.
                    </p>

                    <form
                        className="verification-expired-form"
                        onSubmit={handleResend}
                    >
                        <label htmlFor="expired-email">
                            Email Address
                        </label>

                        <input
                            id="expired-email"
                            type="email"
                            value={email}
                            onChange={(event) =>
                                setEmail(event.target.value)
                            }
                            placeholder="Enter your email address"
                            required
                        />

                        <FeedbackMessage type={feedback.type}>
                            {feedback.message}
                        </FeedbackMessage>

                        <button
                            type="submit"
                            className="verification-primary-button"
                            disabled={isResending}
                        >
                            {isResending
                                ? "Sending..."
                                : "Resend Verification Email"}
                        </button>
                    </form>

                    <Link
                        to="/login"
                        className="verification-back-link"
                    >
                        Back to Login
                    </Link>
                </div>
            </section>
        </VerificationLayout>
    );
};