import { useNavigate } from "react-router-dom";
import { getSession, clearSession } from "../utils/authSession";

const DashboardPage = () => {
    const navigate = useNavigate();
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

    const handleLogout = () => {
        clearSession();
        navigate("/login", { replace: true });
    };

    return (
        <div>
            <h1>Welcome to RepairLoop!</h1>
            <h2>{dashboardTitles[role] || "Dashboard"}</h2>
            <p>You have successfully logged in.</p>

            <button type="button" onClick={handleLogout}>
                Logout
            </button>
        </div>
    );
};

export default DashboardPage;