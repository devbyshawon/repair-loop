import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { clearSession, getSession } from "../../../utils/authSession";
import logo from "../../../assets/brand/repairloop-logo.svg";
import "../../../styles/dashboard.css";

import Dashboard from "../../../assets/icons/dashboard.svg"
import Repairs from "../../../assets/icons/repairs.svg";
import Invoices from "../../../assets/icons/invoices.svg";
import Appointments from "../../../assets/icons/appointments.svg";
import Complaints from "../../../assets/icons/complaints.svg";
import Logout from "../../../assets/icons/logout.svg";
import NewRequirement from "../../../assets/icons/New.svg";
import Supplier from "../../../assets/icons/Supplier.svg"
import Inventory from "../../../assets/icons/Inventory.svg"
import Purchase from "../../../assets/icons/purchase.svg"

const navigation = {
    Customer: [
        { label: "Dashboard", path: "/dashboard", icon: Dashboard },
        { label: "My Repairs", path: "/repairs", icon: Repairs },
        { label: "My Repair Invoices", path: "/invoices", icon: Invoices },
        { label: "My Loan Devices", path: "/complaints", icon: Complaints },
        { label: "Repair Cost Comparison", path: "/complaints", icon: Complaints },
        { label: "My Appointments", path: "/appointments", icon: Appointments },
        { label: "My Complaints", path: "/complaints", icon: Complaints },
        
    ],
    "Inventory Officer": [
        { label: "Dashboard", path: "/dashboard", icon: Dashboard },
        { label: "Supplier Quotations", path: "/suppliers", icon: Supplier },
        { label: "New Requirement", path: "/suppliers/new", icon: NewRequirement },
        { label: "Inventory", path: "/inventory", icon: Inventory },
        { label: "Purchase Orders", path: "/purchase-orders", icon: Purchase },
        
    ],
    Manager: [
        { label: "Dashboard", path: "/dashboard", icon: Dashboard },
        { label: "Supplier Quotations", path: "/suppliers", icon: "▤" },
        { label: "Invoices", path: "/invoices", icon: Invoices },
        { label: "Payments", path: "/payments", icon: "▣" },
    ],
    Admin: [
        { label: "Dashboard", path: "/dashboard", icon: Dashboard },
        { label: "Supplier Quotations", path: "/suppliers", icon: "▤" },
        { label: "New Requirement", path: "/suppliers/new", icon: "+" },
        { label: "Invoices", path: "/invoices", icon: Invoices },
        { label: "Payments", path: "/payments", icon: "▣" },
    ],
};

export default function DashboardLayout() {
    const session = getSession();
    const navigate = useNavigate();
    const user = session?.user || {};
    const role = user.role || "Customer";

    const links = navigation[role] || [
        { label: "Dashboard", path: "/dashboard", icon: "▦" },
    ];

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
        <div className={`dashboard-shell ${role === "Customer" ? "customer-shell" : ""}`}>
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
                            <img
                                className="dashboard-nav-icon"
                                src={link.icon}
                                alt=""
                            />
                            <span>{link.label}</span>
                        </NavLink>
                    ))}
                </nav>

                <div className="dashboard-sidebar-footer">
                    <div className="dashboard-sidebar-profile">
                        <div className="dashboard-avatar">{initials || "U"}</div>
                        <div className="dashboard-profile-copy">
                            <strong>{displayName}</strong>
                            <span>{user.email || ""}</span>
                        </div>
                    </div>

                    <button className="dashboard-logout" onClick={logout}>
                        <span className="dashboard-nav-icon" aria-hidden="true"><img src={Logout} alt="" /></span>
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