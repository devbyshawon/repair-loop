const icons = {
    dashboard: (
        <>
            <rect x="3" y="3" width="8" height="8" rx="1.5" />
            <rect x="13" y="3" width="8" height="5" rx="1.5" />
            <rect x="13" y="10" width="8" height="11" rx="1.5" />
            <rect x="3" y="13" width="8" height="8" rx="1.5" />
        </>
    ),

    repairs: (
        <>
            <path d="M14.5 6.5a5 5 0 0 0-6.8 6.8L3 18l3 3 4.7-4.7a5 5 0 0 0 6.8-6.8l-3 3-3-3 3-3Z" />
            <path d="m14 4 3-1 4 4-1 3" />
        </>
    ),

    loanDevice: (
        <>
            <rect x="7" y="2" width="10" height="20" rx="2" />
            <path d="M10 5h4M11 19h2" />
            <path d="M3 9v6M1 12h4" />
        </>
    ),

    execution: (
        <>
            <path d="M14.7 6.3a5 5 0 0 0-6.6 6.6L3 18l3 3 5.1-5.1a5 5 0 0 0 6.6-6.6l-3.2 3.2-3-3 3.2-3.2Z" />
        </>
    ),

    invoice: (
        <>
            <path d="M6 2.5h9l4 4V21l-3-1.5L13 21l-3-1.5L7 21l-1-1V2.5Z" />
            <path d="M14 2.5V7h5M9 11h6M9 15h6" />
        </>
    ),

    comparison: (
        <>
            <path d="M4 19V9M10 19V4M16 19v-7M22 19H2" />
            <path d="m3 6 4-3 4 4 5-5 4 3" />
        </>
    ),

    inventory: (
        <>
            <path d="m12 2 9 5-9 5-9-5 9-5Z" />
            <path d="m3 12 9 5 9-5M3 17l9 5 9-5" />
        </>
    ),

    supplier: (
        <>
            <path d="M3 21V8l9-5 9 5v13" />
            <path d="M7 21v-6h10v6M8 10h.01M12 10h.01M16 10h.01" />
            <path d="M2 21h20" />
        </>
    ),

    purchase: (
        <>
            <path d="M3 3h2l2.5 12h11l2-8H6" />
            <circle cx="10" cy="19" r="1.5" />
            <circle cx="17" cy="19" r="1.5" />
            <path d="M10 10h7M13.5 6.5v7" />
        </>
    ),

    payment: (
        <>
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <path d="M2 10h20M6 15h4" />
        </>
    ),

    complaints: (
        <>
            <path d="M12 3 2.8 20h18.4L12 3Z" />
            <path d="M12 9v5M12 17h.01" />
        </>
    ),


    intakeAssessment: (
        <>
            <rect x="5" y="4" width="14" height="18" rx="2" />
            <path d="M9 4V2h6v2" />
            <path d="M9 10h6M9 14h3" />
            <path d="m14 16 2 2 4-4" />
        </>
    ),

    spareParts: (
        <>
            <path d="m12 2 8 4.5v9L12 20l-8-4.5v-9L12 2Z" />
            <path d="m4.5 6.8 7.5 4.3 7.5-4.3M12 11v9" />
            <path d="M8 4.3 16 9" />
            <circle cx="17.5" cy="17.5" r="3.5" />
            <path d="M17.5 15.8v3.4M15.8 17.5h3.4" />
        </>
    ),

    quotation: (
        <>
            <path d="M6 2.5h9l4 4V21H6a2 2 0 0 1-2-2V4.5a2 2 0 0 1 2-2Z" />
            <path d="M14 2.5V7h5M8 11h7M8 15h4" />
            <path d="m15 17 2 2 4-4" />
        </>
    ),

    loanManagement: (
        <>
            <rect x="7" y="2" width="10" height="16" rx="2" />
            <path d="M10 5h4M11 15h2" />
            <path d="M4 13v5a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5" />
            <path d="m9 17 3 2 3-2" />
        </>
    ),

    assignedCases: (
        <>
            <rect x="4" y="4" width="16" height="18" rx="2" />
            <path d="M9 4V2h6v2" />
            <path d="m8 11 1.5 1.5L12 10M14 12h3" />
            <path d="m8 17 1.5 1.5L12 16M14 18h3" />
        </>
    ),

    rework: (
        <>
            <path d="M4 7h11a5 5 0 0 1 0 10h-2" />
            <path d="m7 4-3 3 3 3" />
            <path d="m13 14-3 3 3 3" />
            <path d="M10 10h4" />
        </>
    ),

    returns: (
        <>
            <path d="M4 7h11a5 5 0 0 1 0 10H9" />
            <path d="m7 4-3 3 3 3" />
            <path d="M14 12v5" />
            <path d="M11.5 14.5 14 17l2.5-2.5" />
        </>
    ),

    delivery: (
        <>
            <path d="M2 6h12v11H2z" />
            <path d="M14 10h4l4 4v3h-8z" />
            <circle cx="6" cy="19" r="2" />
            <circle cx="18" cy="19" r="2" />
            <path d="M16 10v4h6" />
        </>
    ),

        appointment: (
        <>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M16 3v4M8 3v4M3 10h18" />
            <path d="m9 15 2 2 4-4" />
        </>
    ),

    managerOverview: (
        <>
        <rect x="3" y="3" width="8" height="8" rx="1.5" />
        <rect x="13" y="3" width="8" height="5" rx="1.5" />
        <rect x="13" y="10" width="8" height="11" rx="1.5" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" />
        </>
    ),

    supplierReview: (
        <>
        <path d="M3 21V8l9-5 9 5v13" />
        <path d="M7 21v-7h10v7M8 9h.01M12 9h.01M16 9h.01" />
        <path d="m9 17 2 2 4-4" />
        </>
    ),

    invoiceManagement: (
        <>
        <path d="M6 2.5h9l4 4V21l-4-2-3 2-3-2-3 2z" />
        <path d="M15 2.5V7h4M9 11h6M9 15h6" />
        </>
    ),

    paymentTracking: (
        <>
        <rect x="2.5" y="5" width="19" height="14" rx="2" />
        <path d="M2.5 10h19M7 15h4" />
        <circle cx="17" cy="15" r="1.5" />
        </>
    ),

    technicianWorkspace: (
        <>
        <path d="M14 6a5 5 0 0 0-6.7 6.7L3 17v4h4l4.3-4.3A5 5 0 0 0 18 10" />
        <path d="m15 3 6 6M17 3h4v4" />
        </>
    ),

    repairInspection: (
        <>
        <path d="M3 4h18v16H3z" />
        <path d="M7 8h6M7 12h4M7 16h3" />
        <circle cx="16.5" cy="14.5" r="3" />
        <path d="m19 17 2 2" />
        </>
    ),

    assignedRepair: (
        <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M8 8h8M8 12h4M8 16h3" />
        <path d="m15 15 2 2 4-4" />
        </>
    ),

    stockMonitoring: (
        <>
        <path d="m3 7 9-4 9 4-9 4z" />
        <path d="M3 7v10l9 4 9-4V7M12 11v10" />
        <path d="m7 5 9 4" />
        </>
    ),

    partsAvailability: (
        <>
        <path d="M4 7h16v14H4z" />
        <path d="M8 7V4h8v3M8 12h8M8 16h5" />
        <path d="m16 15 2 2 3-4" />
        </>
    ),

    purchaseManagement: (
        <>
        <path d="M4 4h2l2.2 11h10.5l2-8H7" />
        <circle cx="10" cy="19" r="1.5" />
        <circle cx="17" cy="19" r="1.5" />
        <path d="M11 9h6M14 6v6" />
        </>
    ),

    deliveryQueue: (
        <>
        <path d="M2 6h12v12H2zM14 10h5l3 4v4h-8z" />
        <circle cx="7" cy="19" r="2" />
        <circle cx="18" cy="19" r="2" />
        <path d="M16 10v4h6" />
        </>
    ),

    dispatchTracking: (
        <>
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="6" r="2" />
        <path d="M8 18h4a4 4 0 0 0 4-4V8" />
        <path d="m13 11 3-3 3 3" />
        </>
    ),

    adminOverview: (
        <>
        <path d="M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z" />
        </>
    ),

    userManagement: (
        <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a6 6 0 0 1 12 0v2z" />
        <path d="M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4v2" />
        </>
    ),

    rolePermissions: (
        <>
        <path d="M12 2 20 5v6c0 5-3.5 8.5-8 11-4.5-2.5-8-6-8-11V5z" />
        <path d="m9 12 2 2 4-4" />
        </>
    ),

    operationsReports: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19V5" />
            <path d="M4 19h17" />
            <rect x="7" y="11" width="3" height="5" rx=".5" />
            <rect x="13" y="7" width="3" height="9" rx=".5" />
            <rect x="19" y="3" width="2" height="13" rx=".5" />
        </svg>
    ),

    systemSettings: (
        <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2z" />
        </>
    ),

    complaintResolution: (
        <>
        <path d="M4 4h16v13H9l-5 4z" />
        <path d="M8 9h8M8 13h5" />
        <path d="m15 16 2 2 4-4" />
        </>
    ),

    warrantyManagement: (
        <>
        <path d="M12 2 20 5v6c0 5-3.5 8.5-8 11-4.5-2.5-8-6-8-11V5z" />
        <path d="M12 7v5l3 2" />
        </>
    ),

    appointmentManagement: (
        <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
        <path d="m9 15 2 2 4-4" />
        </>
    ),

    warrantyClaims: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
            <path d="m9 12 2 2 4-4" />
            <path d="M9 3.1V2" />
        </svg>
    ),

    reworkManagement: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 7v5h-5" />
            <path d="M4 17v-5h5" />
            <path d="M5.6 9A7 7 0 0 1 18 6l2 6" />
            <path d="M18.4 15A7 7 0 0 1 6 18l-2-6" />
        </svg>
    ),

    supplierClaims: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 7 12 3l9 4-9 4-9-4Z" />
            <path d="M3 7v10l9 4 9-4V7" />
            <path d="M12 11v10" />
            <path d="M8 14H5l-2 2" />
            <path d="m3 16 2 2" />
        </svg>
    ),

    assignedRework: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="13" height="17" rx="2" />
            <path d="M8 8h5" />
            <path d="M8 12h3" />
            <path d="M14 16h6" />
            <path d="m17 13 3 3-3 3" />
        </svg>
    ),

};

function SidebarIcon({ name, className = "" }) {
    return (
        <svg
            className={className}
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {icons[name] || icons.dashboard}
        </svg>
    );
};

export default SidebarIcon;