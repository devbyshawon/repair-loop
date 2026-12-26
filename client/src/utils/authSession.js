const TOKEN_KEY = "repairloop_token";
const USER_KEY = "repairloop_user";

const LEGACY_TOKEN_KEY = "repairloopToken";
const LEGACY_USER_KEY = "repairloopUser";

const normalizeUser = (user) => {
    if (!user || typeof user !== "object" || Array.isArray(user)) {
        return null;
    }

    const userId = user.id || user._id;

    if (!userId || !user.role) {
        return null;
    }

    const normalizedId = String(userId);

    return {
        ...user,
        id: normalizedId,
        _id: normalizedId,
    };
};

const clearStorageKeys = (storage) => {
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(USER_KEY);
    storage.removeItem(LEGACY_TOKEN_KEY);
    storage.removeItem(LEGACY_USER_KEY);
};

export const saveSession = (token, user, rememberMe = false) => {
    const normalizedUser = normalizeUser(user);

    if (!token || typeof token !== "string" || !normalizedUser) {
        throw new Error("Invalid authentication session.");
    }

    clearStorageKeys(localStorage);
    clearStorageKeys(sessionStorage);

    const storage = rememberMe ? localStorage : sessionStorage;

    storage.setItem(TOKEN_KEY, token);
    storage.setItem(USER_KEY, JSON.stringify(normalizedUser));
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
            clearStorageKeys(storage);
            continue;
        }

        try {
            const parsedUser = JSON.parse(userData);
            const user = normalizeUser(parsedUser);

            if (user) {
                return { token, user };
            }
        } catch (error) {
            console.error("Invalid stored user session:", error);
        }

        clearStorageKeys(storage);
    }

    return null;
};

export const clearSession = () => {
    clearStorageKeys(localStorage);
    clearStorageKeys(sessionStorage);
};