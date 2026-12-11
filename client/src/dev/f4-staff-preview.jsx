import React from "react";
import ReactDOM from "react-dom/client";
import LoanAdministrationPage from "../pages/loans/LoanAdministrationPage";

if (!import.meta.env.DEV) {
  throw new Error("This development entry is available during development only.");
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LoanAdministrationPage />
  </React.StrictMode>
);
