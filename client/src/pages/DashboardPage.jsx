
import { getSession } from "../utils/authSession";
import { Link } from "react-router-dom";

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
            {['Manager', 'Admin'].includes(role) && <p><Link to="/reports/operations">Repair operations &amp; costs</Link></p>}
            {['Customer', 'Manager', 'Technician', 'Admin'].includes(role) && <p><Link to="/repairs/rework">Failed-test rework</Link></p>}
        </div>
    );
};

export default DashboardPage;
