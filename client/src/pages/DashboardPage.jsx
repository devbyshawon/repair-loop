
import { Link } from "react-router-dom";
import { getSession } from "../utils/authSession";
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
            {["Customer", "Manager", "Technician", "Admin"].includes(role) && (
                <p>
                    <Link to="/repairs/execution">
                        Repair execution
                    </Link>
                </p>
            )}
            <h2>{dashboardTitles[role] || "Dashboard"}</h2>
            <p>You have successfully logged in.</p>
            <LoanDashboardLinks role={role} />
            {role === "Customer" && (
                <p>
                    <Link to="/cost-comparison">
                        Compare repair and replacement costs
                    </Link>
                </p>
            )}

            {["Customer", "Manager", "Admin", "Delivery Staff"].includes(role) && (
                <p>
                    <Link to="/device-transport">
                        {role === "Customer"
                            ? "Request device pickup or delivery"
                            : role === "Delivery Staff"
                                ? "View my delivery tasks"
                                : "Manage device transport"}
                    </Link>
                </p>
            )}
        </div>
    );
};

export default DashboardPage;