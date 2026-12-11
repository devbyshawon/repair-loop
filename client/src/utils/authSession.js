const TOKEN_KEY = "repairloop_token";
const USER_KEY = "repairloop_user";

export const saveSession = (token, user, rememberMe = false) => {
    if (!token || !user || !user.role) {
        throw new Error("Invalid authentication session.");
    }

    [localStorage, sessionStorage].forEach((storage) => {
        storage.removeItem("repairloopToken");
        storage.removeItem("repairloopUser");
        storage.removeItem(TOKEN_KEY);
        storage.removeItem(USER_KEY);
    });

    const storage = rememberMe ? localStorage : sessionStorage;

    storage.setItem(TOKEN_KEY, token);
    storage.setItem(USER_KEY, JSON.stringify(user));
};

export const getSession = () => {
    const storageLocations = [sessionStorage, localStorage];
    for (const storage of storageLocations) {
        const token = storage.getItem(TOKEN_KEY);
        const userData = storage.getItem(USER_KEY);

        if (!token && !userData) {
            continue;
        }

        if (!token || !userData) {
            storage.removeItem(TOKEN_KEY);
            storage.removeItem(USER_KEY);
            continue;
        }

        try {
            const user = JSON.parse(userData);

            if (user && user.id && user.role) {
                return { token, user };
            }
        } catch (error) {
            console.error("Invalid stored user session:", error);
        }

        storage.removeItem(TOKEN_KEY);
        storage.removeItem(USER_KEY);
    }

    return null;
};

export const clearSession = () => {
    [localStorage, sessionStorage].forEach((storage) => {
        storage.removeItem(TOKEN_KEY);
        storage.removeItem(USER_KEY);
        storage.removeItem("repairloopToken");
        storage.removeItem("repairloopUser");
    });
};