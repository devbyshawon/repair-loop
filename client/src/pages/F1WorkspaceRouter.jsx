import { Navigate } from "react-router-dom";
import { getSession } from "../utils/authSession";
import MyRepairRequests from "./customer/MyRepairRequests";
import IntakeWorkspace from "./IntakeWorkspace";

export default function F1WorkspaceRouter() {
    const session = getSession();
    const role = session?.user?.role;

    if (role === "Customer") {
        return <MyRepairRequests />;
    }

    if (["Admin", "Manager", "Technician"].includes(role)) {
        return <IntakeWorkspace />;
    }

    return <Navigate to="/dashboard" replace />;
}