import API from "./authService";

const unwrap = (response) => {
    const payload = response.data;

    if (payload?.success === false) {
        throw new Error(payload.message || "Appointment request failed.");
    }

    return payload?.data;
};

export const createAppointmentService = (token) => {
    const config = {
        headers: {
            Authorization: `Bearer ${token}`,
        },
    };

    const get = async (url, params = {}) => {
        const response = await API.get(url, { ...config, params });
        return unwrap(response);
    };

    const post = async (url, body) => {
        const response = await API.post(url, body, config);
        return unwrap(response);
    };

    const patch = async (url, body) => {
        const response = await API.patch(url, body, config);
        return unwrap(response);
    };

    return {
        listServiceTypes: (includeInactive = false) =>
            get("/appointments/services", includeInactive
                ? { includeInactive: "true" }
                : {}),

        createServiceType: (body) =>
            post("/appointments/services", body),

        updateServiceType: (id, body) =>
            patch(`/appointments/services/${id}`, body),

        listSlots: (params = {}) =>
            get("/appointments/slots", params),

        createSlot: (body) =>
            post("/appointments/slots", body),

        updateSlot: (id, body) =>
            patch(`/appointments/slots/${id}`, body),

        listTechnicians: () =>
            get("/appointments/technicians"),

        listAppointments: (params = {}) =>
            get("/appointments", params),

        getAppointment: (id) =>
            get(`/appointments/${id}`),

        bookAppointment: (body) =>
            post("/appointments", body),

        cancelAppointment: (id, body = {}) =>
            patch(`/appointments/${id}/cancel`, body),

        rescheduleAppointment: (id, body) =>
            patch(`/appointments/${id}/reschedule`, body),

        recordAttendance: (id, body) =>
            patch(`/appointments/${id}/attendance`, body),
    };
};