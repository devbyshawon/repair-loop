import { useState } from "react";
import { Link } from "react-router-dom";

import { getSession, clearSession } from "../../utils/authSession";
import MyLoanAgreements from "../../features/loan-devices/MyLoanAgreements";
import LoanDevicePool from "../../features/loan-devices/LoanDevicePool";
import LoanRequestDialog from "../../features/loan-devices/LoanRequestDialog";
import MyLoanRequests from "../../features/loan-devices/MyLoanRequests";

import "../../styles/f4f8.css";

function LoanDevicesPage() {
    const [session, setSession] = useState(getSession);
    const [selectedDevice, setSelectedDevice] = useState(null);
    const [notice, setNotice] = useState("");
    const [requestRefresh, setRequestRefresh] = useState(0);

    const isCustomer = session?.user?.role === "Customer";

    function handleSignOut() {
        clearSession();
        setSelectedDevice(null);
        setNotice("");
        setSession(null);
    }

    function handleSelectDevice(device) {
        setNotice("");
        setSelectedDevice(device);
    }

    function handleRequestSubmitted() {
        setSelectedDevice(null);
        setNotice("Loan request submitted. Approval is pending.");
        setRequestRefresh((value) => value + 1);
    }

    return (
        <main className="repair-page f4-workspace f4-customer-workspace">
            <header className="repair-page-header">
                <div>
                    <h1>Temporary Device Lending</h1>
                    <p>
                        Browse available replacement devices and manage your
                        temporary device loans.
                    </p>
                </div>

            </header>

            {session && !isCustomer && (
                <div className="repair-alert f4-alert-info" role="status">
                    Personal loan requests and agreements are available to
                    Customer accounts.
                </div>
            )}

            {notice && (
                <div className="repair-alert f4-alert-success" role="status">
                    <span>{notice}</span>
                    <button
                        type="button"
                        className="f4-alert-close"
                        aria-label="Dismiss notification"
                        onClick={() => setNotice("")}
                    >
                        ×
                    </button>
                </div>
            )}

            <div className="f4-page-content">
                <LoanDevicePool
                    onRequest={isCustomer ? handleSelectDevice : undefined}
                />

                {isCustomer && (
                    <MyLoanRequests
                        key={`requests-${session.user.id}`}
                        token={session.token}
                        refreshKey={requestRefresh}
                    />
                )}

                {isCustomer && (
                    <MyLoanAgreements
                        key={`agreements-${session.user.id}`}
                        token={session.token}
                    />
                )}
            </div>

            {isCustomer && selectedDevice && (
                <LoanRequestDialog
                    key={selectedDevice._id}
                    device={selectedDevice}
                    session={session}
                    onClose={() => setSelectedDevice(null)}
                    onSubmitted={handleRequestSubmitted}
                />
            )}
        </main>
    );
}

export default LoanDevicesPage;