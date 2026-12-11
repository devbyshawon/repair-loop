import { Link } from "react-router-dom";

function LoanDashboardLinks({ role }) {
  if (role === "Customer") {
    return <p><Link to="/loan-devices">Browse loan devices and manage my loans</Link></p>;
  }
  if (["Manager", "Admin"].includes(role)) {
    return <p><Link to="/loan-administration">Manage loan devices, requests and returns</Link></p>;
  }
  return null;
}

export default LoanDashboardLinks;
