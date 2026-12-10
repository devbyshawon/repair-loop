export const PasswordVisibilityIcon = ({ visible }) => {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {visible ? (
                <>
                    <path d="M3 3L21 21" />
                    <path d="M10.58 10.59a2 2 0 0 0 2.83 2.83" />
                    <path d="M9.88 5.09A10.94 10.94 0 0 1 12 4.9c5 0 8.27 4.11 9.5 7.1a11.8 11.8 0 0 1-2.04 3.06" />
                    <path d="M6.61 6.61A12.2 12.2 0 0 0 2.5 12c1.23 2.99 4.5 7.1 9.5 7.1a10.9 10.9 0 0 0 4.02-.76" />
                </>
            ) : (
                <>
                    <path d="M2.5 12s3.27-7.1 9.5-7.1 9.5 7.1 9.5 7.1-3.27 7.1-9.5 7.1S2.5 12 2.5 12Z" />
                    <circle cx="12" cy="12" r="3" />
                </>
            )}
        </svg>
    );
};