import repairLoopLogo from "../../assets/brand/repairloop-logo.svg";

const AuthBranding = ({ title, description, footer }) => {
    return (
        <aside className="auth-branding">
            <img
                src={repairLoopLogo}
                alt="RepairLoop"
                className="auth-logo"
            />

            <h1 className="auth-branding-message">
                {title}
            </h1>

            <p className="auth-branding-description">
                {description}
            </p>

            <p className="auth-branding-footer">
                {footer}
            </p>
        </aside>
    );
};

export default AuthBranding;