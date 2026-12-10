import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import AuthBranding from "../../components/auth/AuthBranding";
import { verifyEmail, resendVerificationEmail, } from "../../services/authService";

import "../../styles/auth.css";
import "../../styles/auth-verification.css";

import EmailIcon from "../../assets/icons/EmailIcon.svg";
import Email from "../../assets/icons/Mail.svg";
import SuccessIcon from "../../assets/icons/successIcon.svg"
import WarningImage from "../../assets/icons/expired.svg"


const FeedbackMessage = ({ type, children }) => {
    if (!children) return null;

    return (
        <p className={`verification-feedback verification-feedback--${type}`}>
            {children}
        </p>
    );
};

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

                if (response.success || response.code === "EMAIL_VERIFIED" 
                    || response.code === "ALREADY_VERIFIED") {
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
        return () => { isActive = false; };
    }, [location.search, navigate]);

    return (
        <div className="auth-page">
            {/* Left Banding Panel */}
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

            {/* Right Panel */}
            <main className="auth-main">
                <section className="auth-card">
                    <div className="verification-loading">
                        <div className="verification-icon">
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

export const VerificationPendingPage = () => {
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
            const response = await resendVerificationEmail(email.trim().toLowerCase());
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

    return (
        <div className="auth-page">
            {/* Left Banding Panel */}
            <AuthBranding 
                title={<>One more<br /> Step!</>}
                description={
                    <>
                        Verify your email address to<br />
                        secure your RepairLoop account<br />
                        and get started with our services.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            {/* Right Recovery verification Panel */}
            <main className="auth-main">
                <section className="auth-card">
                    <div>
                        <div className="verification-icon">
                            <img src={EmailIcon} alt="Email" />
                        </div>

                        <h2 className="verification-heading">
                            Verify Your Email Address
                        </h2>

                        <p className="verification-description">
                            We've sent a verification link to your email address.
                        </p>

                        {email && (
                            <div className="verification-email-box">
                                <div className="verification-email-label">
                                    <img src={Email} alt="Email" height="20" width="20"/>
                                    <span>Email address</span>
                                </div>
                                <strong>{email}</strong>
                            </div>
                        )}

                        <div className="verification-instructions">
                            <strong>Please check your inbox and click the verification link</strong>
                            <p>to activate your account.</p>
                            <p><strong>Didn't receive the email? Check your spam or junk folder.</strong></p>
                        </div>

                        <FeedbackMessage type={feedback.type}>
                            {feedback.message}
                        </FeedbackMessage>

                        <button
                            type="button"
                            className="verification-resend-button"
                            onClick={handleResend}
                            disabled={isResending}
                        >
                            {isResending
                            ? "Sending..."
                            : "Resend Verification Email"}
                        </button>

                        <p className="verification-back">
                            Back to{" "}
                            <Link to="/login">Login</Link>
                        </p>
                    </div>
                </section>
            </main>
        </div>
    )
};

export const VerificationSuccessPage = () => {
    return (
        <div className="auth-page">
            {/* Left Banding Panel */}
            <AuthBranding 
                title={<>You're All Set!</>}
                description={
                    <>
                        Your email is verified! You're now ready to<br />
                        access your RepairLoop account and<br />
                        explore our services.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            {/* Right Recovery verification Panel */}
            <main className="auth-main">
                <section className="auth-card">
                    <div>
                        <div className="verification-icon verification--icon">
                            <img src={SuccessIcon} alt="Success" />
                        </div>

                        <h2 className="verification-heading verification--heading">
                            Email Verified Successfully!
                        </h2>

                        <p className="verification--description">
                            Your email address has been verified.<br />
                            Your RepairLoop account is now ready.
                        </p>

                        <p className="verification--description">
                            Your account is now verified and ready to use.
                        </p>

                        <Link
                            to="/login"
                            className="verification-primary-button verification-link-button"
                        >
                            Continue to Login
                        </Link>
                    </div>
                </section>
            </main>
        </div>
    )
};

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
            const response = await resendVerificationEmail(email.trim().toLowerCase());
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
        <div className="auth-page">
            <AuthBranding
                title={<>Need a New Link?</>}
                description={
                    <>
                        Your previous verification link has expired.<br />
                        Request a new verification email to secure<br />
                        your RepairLoop account and get started.
                    </>
                }
                footer={"Your account security matters to us"}
            />

            <main className="auth-main">
                <section className="auth-card">
                    <div>
                        <div className="verification-icon">
                            <img src={WarningImage} alt="Warning" />
                        </div>

                        <h2 className="verification-heading">
                            Verification Link Expired
                        </h2>

                        <p className="verification-description">
                            This verification link is no longer valid.<br />
                            Request a new link to verify your email address.
                        </p>

                        <form
                            className="verification-form"
                            onSubmit={handleResend}
                            noValidate
                        >
                            <div className="verification-field">
                                <label htmlFor="expiredResetEmail">
                                    Email Address
                                </label>

                                <input
                                    id="expiredResetEmail"
                                    type="email"
                                    placeholder="Enter your email address"
                                    value={email}
                                    onChange={(event) => {
                                        setEmail(event.target.value);
                                        setFeedback({
                                            type: "",
                                            message: "",
                                        });
                                    }}
                                    autoComplete="email"
                                    aria-invalid={feedback.type === "error"}
                                    required
                                />
                            </div>

                            <FeedbackMessage type={feedback.type}>
                                {feedback.message}
                            </FeedbackMessage>

                            <button
                                type="submit"
                                className="verification-button"
                                disabled={isResending}
                            >
                                {isResending
                                    ? "Resending..."
                                    : "Request New Verification Email"}
                            </button>
                        </form>

                        <p className="verification-back">
                            Back to{" "}
                            <Link to="/login">Login</Link>
                        </p>
                    </div>
                </section>
            </main>
        </div>
    );
};