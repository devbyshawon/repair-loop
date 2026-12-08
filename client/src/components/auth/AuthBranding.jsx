import repairLoopLogo from "../../assets/brand/repairloop-logo.svg";

const AuthBranding = () => {
    return (
        <aside className="auth-branding">
        <img
            src={repairLoopLogo}
            alt="RepairLoop"
            className="auth-logo"
        />

        <h1 className="auth-branding-message">
            Welcome to
            <br />
            RepairLoop
        </h1>

        <p className="auth-branding-description">
            Your trusted platform for reliable 
            repair services and seamless 
            service management.
        </p>

        <p className="auth-branding-footer">
            Repair services, made simpler.
        </p>

        </aside>
    );
};

export default AuthBranding;