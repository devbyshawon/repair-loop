import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import API from "../../../services/authService";
import { getSession } from "../../../utils/authSession";
import { formatBDT, formatInvoiceDate } from "../../../services/invoicingService";
import SidebarIcon from "./SidebarIcon";

const EMPLOYEE_ROLES = {
    Admin: ["Manager", "Technician", "Inventory Officer", "Delivery Staff"],
    Manager: ["Technician", "Inventory Officer", "Delivery Staff"],
};

const readArray = (response, key) => {
    const payload = response?.data ?? response;

    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.[key])) return payload[key];
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.data?.[key])) return payload.data[key];

    return [];
};

const isOpenStatus = (status) =>
    !["completed", "delivered", "cancelled", "rejected", "closed", "resolved"].includes(
        String(status || "").toLowerCase()
    );

const getPartQuantity = (part) =>
    Number(part.availableQuantity ?? part.quantityAvailable ?? part.quantity ?? 0);

const getPartThreshold = (part) =>
    Number(part.reorderLevel ?? part.minimumStock ?? part.minStock ?? 0);

const getEmployeeId = (employee) => employee._id || employee.id;

const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("en-BD", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Dhaka",
    }).format(date);
};

function OverviewStat({ title, value, description, icon, path }) {
    return (
        <Link to={path} className="customer-stat-card role-dashboard-card">
            <div className="customer-stat-heading">
                <div className="role-dashboard-card-icon">
                    <SidebarIcon name={icon} className="role-dashboard-icon" />
                </div>
                <span className="customer-stat-title">{title}</span>
            </div>

            <strong className="customer-stat-value">{value}</strong>
            <small className="customer-stat-description">{description}</small>
        </Link>
    );
}

function EmployeeManagement({ role }) {
    const manageableRoles = EMPLOYEE_ROLES[role] || [];

    const [employees, setEmployees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [roleFilter, setRoleFilter] = useState("All");
    const [editingId, setEditingId] = useState(null);

    const [createForm, setCreateForm] = useState({
        fullName: "",
        email: "",
        phone: "",
        role: manageableRoles[0] || "",
    });

    const [editForm, setEditForm] = useState({
        fullName: "",
        phone: "",
        role: "",
    });

    const loadEmployees = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const response = await API.get("/admin/employees");
            setEmployees(readArray(response, "employees"));
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Could not load employee accounts."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadEmployees();
    }, [loadEmployees]);

    const filteredEmployees = useMemo(
        () =>
            roleFilter === "All"
                ? employees
                : employees.filter((employee) => employee.role === roleFilter),
        [employees, roleFilter]
    );

    const updateCreateField = (event) => {
        const { name, value } = event.target;
        setCreateForm((previous) => ({ ...previous, [name]: value }));
    };

    const createEmployee = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const response = await API.post("/admin/employees", createForm);

            setSuccess(
                response.data?.message ||
                "Employee created. An invitation email has been sent."
            );

            setCreateForm({
                fullName: "",
                email: "",
                phone: "",
                role: manageableRoles[0] || "",
            });

            await loadEmployees();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Could not create the employee account."
            );
        } finally {
            setSaving(false);
        }
    };

    const startEditing = (employee) => {
        setEditingId(getEmployeeId(employee));
        setEditForm({
            fullName: employee.fullName || "",
            phone: employee.phone || "",
            role: employee.role || manageableRoles[0] || "",
        });
        setError("");
        setSuccess("");
    };

    const saveEmployee = async (event) => {
        event.preventDefault();
        if (!editingId) return;

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            await API.patch(`/admin/employees/${editingId}`, editForm);
            setSuccess("Employee information updated.");
            setEditingId(null);
            await loadEmployees();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Could not update this employee."
            );
        } finally {
            setSaving(false);
        }
    };

    const toggleEmployeeStatus = async (employee) => {
        const employeeId = getEmployeeId(employee);
        if (!employeeId) return;

        const nextStatus = employee.isActive !== true;

        const confirmed = window.confirm(
            `${nextStatus ? "Activate" : "Deactivate"} ${employee.fullName || "this employee"}?`
        );

        if (!confirmed) return;

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            await API.patch(`/admin/employees/${employeeId}/status`, {
                isActive: nextStatus,
            });

            setSuccess(
                `${employee.fullName || "Employee"} account ${nextStatus ? "activated" : "deactivated"}.`
            );

            await loadEmployees();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Could not update employee account status."
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="customer-panel manager-employee-panel">
            <div className="customer-panel-heading">
                <div>
                    <h2>Employee Management</h2>
                    <p>
                        Create employee accounts, manage team details, and
                        control account access.
                    </p>
                </div>

                <span className="manager-employee-count">
                    {loading ? "Loading…" : `${employees.length} employees`}
                </span>
            </div>

            {error && (
                <div className="customer-dashboard-error" role="alert">
                    {error}
                </div>
            )}

            {success && (
                <div className="manager-success-message" role="status">
                    {success}
                </div>
            )}

            <form className="manager-employee-form" onSubmit={createEmployee}>
                <h3>Create Employee Account</h3>

                <div className="manager-form-grid">
                    <label>
                        Full name
                        <input
                            name="fullName"
                            value={createForm.fullName}
                            onChange={updateCreateField}
                            placeholder="Employee full name"
                            minLength={2}
                            maxLength={100}
                            required
                        />
                    </label>

                    <label>
                        Email address
                        <input
                            name="email"
                            type="email"
                            value={createForm.email}
                            onChange={updateCreateField}
                            placeholder="employee@example.com"
                            required
                        />
                    </label>

                    <label>
                        Phone number
                        <input
                            name="phone"
                            type="tel"
                            value={createForm.phone}
                            onChange={updateCreateField}
                            placeholder="+8801XXXXXXXXX"
                            required
                        />
                    </label>

                    <label>
                        Employee role
                        <select
                            name="role"
                            value={createForm.role}
                            onChange={updateCreateField}
                            required
                        >
                            {manageableRoles.map((employeeRole) => (
                                <option key={employeeRole} value={employeeRole}>
                                    {employeeRole}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <button
                    className="customer-primary-action manager-form-submit"
                    type="submit"
                    disabled={saving || !manageableRoles.length}
                >
                    {saving ? "Please wait…" : "Create Employee & Send Invitation"}
                </button>

                <p className="manager-form-note">
                    The employee receives an invitation email to set up their
                    account password.
                </p>
            </form>

            <div className="manager-employee-list-heading">
                <div>
                    <h3>Employee Accounts</h3>
                    <p>Review and manage employees assigned to your organization.</p>
                </div>

                <select
                    aria-label="Filter employees by role"
                    value={roleFilter}
                    onChange={(event) => setRoleFilter(event.target.value)}
                >
                    <option value="All">All roles</option>
                    {manageableRoles.map((employeeRole) => (
                        <option key={employeeRole} value={employeeRole}>
                            {employeeRole}
                        </option>
                    ))}
                </select>
            </div>

            {loading ? (
                <p className="customer-dashboard-empty">Loading employees…</p>
            ) : filteredEmployees.length === 0 ? (
                <p className="customer-dashboard-empty">
                    No employee accounts found for this filter.
                </p>
            ) : (
                <div className="manager-employee-table-wrap">
                    <table className="manager-employee-table">
                        <thead>
                            <tr>
                                <th>Employee</th>
                                <th>Role</th>
                                <th>Phone</th>
                                <th>Email verification</th>
                                <th>Account</th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {filteredEmployees.map((employee) => {
                                const employeeId = getEmployeeId(employee);
                                const isEditing = editingId === employeeId;

                                return (
                                    <tr key={employeeId}>
                                        <td>
                                            {isEditing ? (
                                                <input
                                                    value={editForm.fullName}
                                                    onChange={(event) =>
                                                        setEditForm((previous) => ({
                                                            ...previous,
                                                            fullName: event.target.value,
                                                        }))
                                                    }
                                                    aria-label="Employee full name"
                                                />
                                            ) : (
                                                <>
                                                    <strong>{employee.fullName || "Unnamed employee"}</strong>
                                                    <small>{employee.email}</small>
                                                </>
                                            )}
                                        </td>

                                        <td>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.role}
                                                    onChange={(event) =>
                                                        setEditForm((previous) => ({
                                                            ...previous,
                                                            role: event.target.value,
                                                        }))
                                                    }
                                                    aria-label="Employee role"
                                                >
                                                    {manageableRoles.map((item) => (
                                                        <option key={item} value={item}>{item}</option>
                                                    ))}
                                                </select>
                                            ) : employee.role}
                                        </td>

                                        <td>
                                            {isEditing ? (
                                                <input
                                                    value={editForm.phone}
                                                    onChange={(event) =>
                                                        setEditForm((previous) => ({
                                                            ...previous,
                                                            phone: event.target.value,
                                                        }))
                                                    }
                                                    aria-label="Employee phone"
                                                />
                                            ) : employee.phone || "—"}
                                        </td>

                                        <td>
                                            <span className={`manager-status ${employee.isEmailVerified ? "is-verified" : "is-unverified"}`}>
                                                {employee.isEmailVerified ? "Verified" : "Not verified"}
                                            </span>
                                        </td>

                                        <td>
                                            <span className={`manager-status ${employee.isActive ? "is-active" : "is-inactive"}`}>
                                                {employee.isActive ? "Active" : "Inactive"}
                                            </span>
                                        </td>

                                        <td>
                                            <div className="manager-employee-actions">
                                                {isEditing ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={saveEmployee}
                                                            disabled={saving}
                                                        >
                                                            Save
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="is-secondary"
                                                            onClick={() => setEditingId(null)}
                                                            disabled={saving}
                                                        >
                                                            Cancel
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => startEditing(employee)}
                                                            disabled={saving}
                                                        >
                                                            Edit
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="is-secondary"
                                                            onClick={() => toggleEmployeeStatus(employee)}
                                                            disabled={saving}
                                                        >
                                                            {employee.isActive ? "Deactivate" : "Activate"}
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

export default function ManagerAdminOverview({ role }) {
    const [data, setData] = useState({
        loading: true,
        errors: [],
        cases: [],
        appointments: [],
        parts: [],
        invoices: [],
        complaints: [],
        deliveries: [],
    });

    const loadOverview = useCallback(async () => {
        setData((previous) => ({
            ...previous,
            loading: true,
            errors: [],
        }));

        const requests = [
            ["Repair cases", () => API.get("/cases"), "cases"],
            ["Appointments", () => API.get("/appointments", { params: { page: 1, limit: 50 } }), "appointments"],
            ["Inventory", () => API.get("/inventory", { params: { page: 1, limit: 100 } }), "parts"],
            ["Invoices", () => API.get("/invoices"), "invoices"],
            ["Complaints", () => API.get("/complaints"), "complaints"],
            ["Delivery tasks", () => API.get("/transport", { params: { page: 1, limit: 100, status: "All" } }), "tasks"],
        ];

        const results = await Promise.allSettled(
            requests.map(([, request]) => request())
        );

        const nextData = {
            cases: [],
            appointments: [],
            parts: [],
            invoices: [],
            complaints: [],
            deliveries: [],
        };

        const errors = [];

        results.forEach((result, index) => {
            const [label, , key] = requests[index];

            if (result.status === "rejected") {
                errors.push(label);
                return;
            }

            const arrayKey = key === "tasks" ? "tasks" : key;
            const values = readArray(result.value, arrayKey);

            if (key === "tasks") {
                nextData.deliveries = values;
            } else {
                nextData[key] = values;
            }
        });

        setData({
            ...nextData,
            errors,
            loading: false,
        });
    }, []);

    useEffect(() => {
        loadOverview();
    }, [loadOverview]);

    const activeCases = data.cases.filter((item) =>
        isOpenStatus(item.status)
    );

    const pendingAppointments = data.appointments.filter((item) =>
        ["BOOKED", "PENDING", "CONFIRMED"].includes(
            String(item.status || "").toUpperCase()
        )
    );

    const lowStockParts = data.parts.filter((part) => {
        const quantity = getPartQuantity(part);
        const threshold = getPartThreshold(part);

        return (
            part.isOutOfStock === true ||
            quantity <= 0 ||
            (threshold > 0 && quantity <= threshold)
        );
    });

    const unpaidInvoices = data.invoices.filter(
        (invoice) => Number(invoice.outstandingAmountPaisa || 0) > 0
    );

    const outstandingAmount = unpaidInvoices.reduce(
        (total, invoice) =>
            total + Number(invoice.outstandingAmountPaisa || 0),
        0
    );

    const openComplaints = data.complaints.filter((item) =>
        isOpenStatus(item.status)
    );

    const pendingDeliveries = data.deliveries.filter((item) =>
        isOpenStatus(item.status)
    );

    const stats = [
        {
            title: "Active Repair Cases",
            value: activeCases.length,
            description: "Repair cases currently open",
            icon: "assignedRepair",
            path: "/repairs/intake",
        },
        {
            title: "Pending Appointments",
            value: pendingAppointments.length,
            description: "Booked or awaiting confirmation",
            icon: "appointmentManagement",
            path: "/appointments",
        },
        {
            title: "Low-Stock Parts",
            value: lowStockParts.length,
            description: "Parts requiring stock attention",
            icon: "stockMonitoring",
            path: "/inventory",
        },
        {
            title: "Unpaid Invoices",
            value: unpaidInvoices.length,
            description: `${formatBDT(outstandingAmount)} outstanding`,
            icon: "invoiceManagement",
            path: "/invoices",
        },
        {
            title: "Open Complaints",
            value: openComplaints.length,
            description: "Complaints awaiting resolution",
            icon: "complaintResolution",
            path: "/complaints",
        },
        {
            title: "Pending Delivery Tasks",
            value: pendingDeliveries.length,
            description: "Pickup and delivery tasks still open",
            icon: "deliveryQueue",
            path: "/device-transport",
        },
    ];

    const recentCases = [...data.cases]
        .sort(
            (a, b) =>
                new Date(b.updatedAt || b.createdAt || 0) -
                new Date(a.updatedAt || a.createdAt || 0)
        )
        .slice(0, 5);

    return (
        <section className="manager-admin-overview">
            <section className="customer-panel">
                <div className="customer-panel-heading">
                    <div>
                        <h2>Live Operational Overview</h2>
                        <p>
                            {role === "Admin"
                                ? "A system-wide snapshot of RepairLoop operations."
                                : "A live snapshot of your team's operational activities."}
                        </p>
                    </div>

                    <button
                        type="button"
                        className="manager-refresh-button"
                        onClick={loadOverview}
                        disabled={data.loading}
                    >
                        {data.loading ? "Refreshing…" : "Refresh"}
                    </button>
                </div>

                {data.errors.length > 0 && (
                    <div className="customer-dashboard-error" role="alert">
                        Could not load: {data.errors.join(", ")}. Other available
                        statistics are still displayed.
                    </div>
                )}

                <div className="customer-stats-grid manager-admin-stats-grid">
                    {stats.map((stat) => (
                        <OverviewStat
                            key={stat.title}
                            {...stat}
                            value={data.loading ? "—" : stat.value}
                        />
                    ))}
                </div>

                <div className="manager-admin-detail-grid">
                    <div className="manager-admin-detail-card">
                        <div className="customer-panel-heading">
                            <div>
                                <h3>Recently Updated Repairs</h3>
                                <p>Latest repair case activity.</p>
                            </div>
                            <Link to="/repairs/intake" className="customer-text-action">
                                View all
                            </Link>
                        </div>

                        {data.loading ? (
                            <p className="customer-dashboard-empty">Loading repair cases…</p>
                        ) : recentCases.length === 0 ? (
                            <p className="customer-dashboard-empty">No repair cases available.</p>
                        ) : (
                            recentCases.map((item) => (
                                <div className="customer-invoice-row" key={item._id}>
                                    <div>
                                        <strong>{item.caseNumber || "Repair case"}</strong>
                                        <small>
                                            {item.device?.brand || ""} {item.device?.model || ""}
                                            {" · "}{formatDate(item.updatedAt || item.createdAt)}
                                        </small>
                                    </div>
                                    <span className="repair-status">
                                        {item.status || "Pending"}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>

                    <div className="manager-admin-detail-card">
                        <div className="customer-panel-heading">
                            <div>
                                <h3>Operational Attention</h3>
                                <p>Items that may need follow-up.</p>
                            </div>
                        </div>

                        <Link to="/inventory" className="manager-attention-row">
                            <span>Low-stock parts</span>
                            <strong>{data.loading ? "—" : lowStockParts.length}</strong>
                        </Link>

                        <Link to="/invoices" className="manager-attention-row">
                            <span>Unpaid invoices</span>
                            <strong>{data.loading ? "—" : unpaidInvoices.length}</strong>
                        </Link>

                        <Link to="/complaints" className="manager-attention-row">
                            <span>Open complaints</span>
                            <strong>{data.loading ? "—" : openComplaints.length}</strong>
                        </Link>

                        <Link to="/device-transport" className="manager-attention-row">
                            <span>Pending delivery tasks</span>
                            <strong>{data.loading ? "—" : pendingDeliveries.length}</strong>
                        </Link>

                        <Link to="/invoices" className="manager-attention-row">
                            <span>Outstanding amount</span>
                            <strong>{data.loading ? "—" : formatBDT(outstandingAmount)}</strong>
                        </Link>
                    </div>
                </div>
            </section>

            <EmployeeManagement role={role} />
        </section>
    );
}