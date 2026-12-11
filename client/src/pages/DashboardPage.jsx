
import { Link } from "react-router-dom";
import { getSession } from "../utils/authSession";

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
                <p><Link to="/repairs/execution">Repair execution</Link></p>
            )}
            <h2>{dashboardTitles[role] || "Dashboard"}</h2>
            <p>You have successfully logged in.</p>
        </div>
    );
};

export default DashboardPage;