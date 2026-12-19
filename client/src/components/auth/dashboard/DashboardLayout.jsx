
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { clearSession, getSession } from "../../../utils/authSession";
import logo from "../../../assets/brand/repairloop-logo.svg";
import "../../../styles/dashboard.css";

import SidebarIcon from "./SidebarIcon";
import Logout from "../../../assets/icons/logout.svg";

const navigation = {
    Customer: [
        { label: "Dashboard", path: "/dashboard", icon: "dashboard" },
        { label: "My Repair Requests", path: "/repairs/intake", icon: "repairs" },
        { label: "Temporary Device Lending", path: "/loan-devices", icon: "loanDevice" },
        { label: "Repair Execution", path: "/repairs/execution", icon: "execution" },
        { label: "Failed-Test Rework", path: "/repairs/rework", icon: "rework" },
        { label: "F11 - Coming Soon", path: "/f11-placeholder", icon: "returns" },
        { label: "F15 - Coming Soon", path: "/f15-placeholder", icon: "delivery" },
        { label: "My Repair Invoices", path: "/invoices", icon: "invoice" },
        { label: "Repair Cost Comparison", path: "/cost-comparison", icon: "comparison" },
    ],
    
    Admin: [
        { label: "Dashboard", path: "/dashboard", icon: "dashboard" },
        { label: "Repair Intake & Assessment", path: "/repairs/intake", icon: "intakeAssessment" },
        { label: "Spare-Part Inventory", path: "/inventory", icon: "spareParts" },
        { label: "Supplier Quotation Comparison", path: "/suppliers", icon: "quotation" },
        { label: "Loan Device Management", path: "/loan-administration", icon: "loanManagement" },
        { label: "Repair Execution", path: "/repairs/execution", icon: "execution" },
        { label: "Purchase Orders", path: "/purchase-orders", icon: "purchase" },
        { label: "Invoices", path: "/invoices", icon: "invoice" },
        { label: "Payments", path: "/payments", icon: "payment" },
        { label: "Failed-Test Rework", path: "/repairs/rework", icon: "rework" },
        { label: "F11 - Coming Soon", path: "/f11-placeholder", icon: "returns" },
        { label: "F15 - Coming Soon", path: "/f15-placeholder", icon: "delivery" },
    ],

    Manager: [
        { label: "Dashboard", path: "/dashboard", icon: "dashboard" },
        { label: "Repair Intake & Assessment", path: "/repairs/intake", icon: "intakeAssessment" },
        { label: "Spare-Part Inventory", path: "/inventory", icon: "spareParts" },
        { label: "Supplier Quotation Comparison", path: "/suppliers", icon: "quotation" },
        { label: "Loan Device Management", path: "/loan-administration", icon: "loanManagement" },
        { label: "Repair Execution", path: "/repairs/execution", icon: "execution" },
        { label: "Purchase Orders", path: "/purchase-orders", icon: "purchase" },
        { label: "Invoices", path: "/invoices", icon: "invoice" },
        { label: "Payments", path: "/payments", icon: "payment" },
        { label: "Failed-Test Rework", path: "/repairs/rework", icon: "rework" },
        { label: "F11 - Coming Soon", path: "/f11-placeholder", icon: "returns" },
        { label: "F15 - Coming Soon", path: "/f15-placeholder", icon: "delivery" },
    ],

    Technician: [
        { label: "Dashboard", path: "/dashboard", icon: "dashboard" },
        { label: "Assigned Repair Cases", path: "/repairs/intake", icon: "assignedCases" },
        { label: "Repair Execution", path: "/repairs/execution", icon: "execution" },
        { label: "Failed-Test Rework", path: "/repairs/rework", icon: "rework" },
        { label: "F11 - Coming Soon", path: "/f11-placeholder", icon: "returns" },
        { label: "F15 - Coming Soon", path: "/f15-placeholder", icon: "delivery" },
    ],

    "Inventory Officer": [
        { label: "Dashboard", path: "/dashboard", icon: "dashboard" },
        { label: "Spare-Part Inventory", path: "/inventory", icon: "spareParts" },
        { label: "Supplier Quotation Comparison", path: "/suppliers", icon: "quotation" },
        { label: "Purchase Orders", path: "/purchase-orders", icon: "purchase" },
    ],

    "Delivery Staff": [
        { label: "Dashboard", path: "/dashboard", icon: "dashboard" },
    ],
};

export default function DashboardLayout() {
    const session = getSession();
    const navigate = useNavigate();

    const user = session?.user || {};
    const role = user.role;

    const links = navigation[role] || navigation["Delivery Staff"];

    const displayName =
        user.fullName || user.name || user.username || "RepairLoop User";

    const initials = displayName
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();

    const logout = () => {
        clearSession();
        navigate("/login", { replace: true });
    };

    return (
        <div className="dashboard-shell">
            <aside className="dashboard-sidebar">
                <div className="dashboard-brand">
                    <img src={logo} alt="RepairLoop" />
                </div>

                <nav className="dashboard-nav">
                    {links.map((link) => (
                        <NavLink
                            key={link.path}
                            to={link.path}
                            end={link.path === "/dashboard"}
                            className={({ isActive }) =>
                                `dashboard-nav-link ${isActive ? "active" : ""}`
                            }
                        >
                            <SidebarIcon
                                name={link.icon}
                                className="dashboard-nav-icon"
                            />
                            <span>{link.label}</span>
                        </NavLink>
                    ))}
                </nav>

                <div className="dashboard-sidebar-footer">
                    <div className="dashboard-sidebar-profile">
                        <div className="dashboard-avatar">
                            {initials || "U"}
                        </div>

                        <div className="dashboard-profile-copy">
                            <strong>{displayName}</strong>
                            <span>{user.email || ""}</span>
                        </div>
                    </div>

                    <button className="dashboard-logout" onClick={logout}>
                        <span className="dashboard-nav-icon">
                            <img src={Logout} alt="" />
                        </span>
                        Logout
                    </button>
                </div>
            </aside>

            <main className="dashboard-main">
                <Outlet />
            </main>
        </div>
    );
}