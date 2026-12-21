import { Navigate } from "react-router-dom";
import { getSession } from "../../utils/authSession";

const VALID_ROLES = [
    "Customer",
    "Manager",
    "Technician",
    "Inventory Officer",
    "Delivery Staff",
    "Admin",
];

const ProtectedRoute = ({ children, allowedRoles }) => {
    const session = getSession();
    if (!session) {
        return <Navigate to="/login" replace />;
    }

    const userRole = session?.user?.role;
    if (!VALID_ROLES.includes(userRole)) {
        return <Navigate to="/login" replace />;
    }

    if (allowedRoles && !allowedRoles.includes(userRole)) {
        return <Navigate to="/dashboard" replace />;
    }

    return children;
};

export default ProtectedRoute;