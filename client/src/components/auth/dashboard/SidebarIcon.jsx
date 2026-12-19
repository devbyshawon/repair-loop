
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

};

export default function SidebarIcon({ name, className = "" }) {
    return (
        <svg
            className={className}
            xmlns="http://www.w3.org/2000/svg"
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
}