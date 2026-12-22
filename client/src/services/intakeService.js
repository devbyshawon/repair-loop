import API from "./authService";
import { clearSession } from "../utils/authSession";

function handleApiError(error) {
    if (error.response?.status === 401) {
        clearSession();
        window.location.assign("/login");
    }

    return new Error(
        error.response?.data?.message || "Could not contact the API.",
        { cause: error }
    );
}

export async function caseRequest(path, options = {}) {
    try {
        const response = await API.request({
            url: path,
            method: options.method || "GET",
            data:
                options.body instanceof FormData
                    ? options.body
                    : typeof options.body === "string"
                      ? JSON.parse(options.body)
                      : options.body,
            responseType: options.responseType,
            headers:
                options.body instanceof FormData
                    ? { "Content-Type": undefined }
                    : undefined,
        });

        return response.data;
    } catch (error) {
        throw handleApiError(error);
    }
}

export async function casePhoto(caseId, photoId) {
    try {
        const response = await API.get(
            `/cases/${caseId}/photos/${photoId}`,
            { responseType: "blob" }
        );

        return response.data;
    } catch (error) {
        throw handleApiError(error);
    }
}