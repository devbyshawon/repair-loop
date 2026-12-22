
import { getSession } from "../utils/authSession";
import { Link } from "react-router-dom";
import LoanDashboardLinks from "../features/loan-devices/LoanDashboardLinks";

const DashboardPage = () => {
    const session = getSession();
    const role = session?.user?.role;

    const dashboardTitles = {
        Customer: "Customer Dashboard",
        Manager: "Manager Dashboard",
        Technician: "Technician Dashboard",
        "Inventory Officer": "Inventory Officer Dashboard",
        "Delivery Staff": "Delivery Staff Dashboard",
        Admin: "Admin Dashboard",
    };

    return (
        <div>
            <h1>Welcome to RepairLoop!</h1>
            <h2>{dashboardTitles[role] || "Dashboard"}</h2>
            <p>You have successfully logged in.</p>
            {["Customer", "Manager", "Admin", "Technician"].includes(role) && <>
                <p><Link to="/repair-warranty">{role === "Customer" ? "Request warranty support and track follow-up repairs" : role === "Technician" ? "View warranty claims for my assigned repairs" : "Review warranty claims and follow-up outcomes"}</Link></p>
                <p><Link to="/repairs/intake">Repair cases, assessment and quotations</Link></p>
                <p><Link to="/repairs/execution">Repair execution and quality verification</Link></p>
            </>}
            <LoanDashboardLinks role={role} />
            {role === "Customer" && <p><Link to="/cost-comparison">Compare repair and replacement costs</Link></p>}
            {["Customer", "Manager", "Admin", "Delivery Staff"].includes(role) && <p><Link to="/device-transport">
                {role === "Customer" ? "Request device pickup, delivery or collection" : role === "Delivery Staff" ? "View my assigned transport tasks" : "Manage device transport and assign Delivery Staff"}
            </Link></p>}
        </div>
    );
};

export default DashboardPage;
